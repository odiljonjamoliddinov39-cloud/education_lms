import { randomBytes, timingSafeEqual } from 'node:crypto';
import { requireAuth } from './auth.js';
import { listUsers, findById } from './store.js';
import { hasPermission } from './roles.js';
import { createCollection } from './collection.js';
import { todayIso } from './payments.js';
import { loadConfig, saveConfig, accessIds } from './finance.js';
import * as S from './salesKpi.js';
import { leads, loadSales, saveSales, effectiveLeads, sellerCard, validDate, SELLER_CAT } from './sales.js';
import { getSetting, setSetting } from './settings.js';

// Leads, trials and the operator's own report, plus the connections that bring leads in from other systems.
//
//   GET    /api/sales/context                 who the viewer is here (manager / operator / trial admin), courses, operators
//   GET    /api/sales/leads                   the leads this person may see (?seller=&month=)
//   POST   /api/sales/leads                   an operator adds a trial student
//   PATCH  /api/sales/leads/:id               stage (operator stages only) and trial day
//   POST   /api/sales/leads/:id/trial         the responsible admin: came / did not come
//   POST   /api/sales/leads/:id/register      the responsible admin: joined a group
//   POST   /api/sales/leads/:id/payment       the responsible admin: first payment
//   DELETE /api/sales/leads/:id               manager only
//   GET    /api/sales/seller/:id              an operator's card for a month
//   PUT    /api/sales/trial-admins, /viewers, /goal/:id     manager settings
//   GET/PUT/DELETE /api/integrations[/:key], POST /api/integrations/:key/verify|sync   manager: set up the connections
//   POST   /api/integrations/leads                     (API key)  another system sends a lead
//   POST   /api/integrations/bitrix24/events?token=    Bitrix24 outgoing webhook
//   POST   /api/integrations/amocrm/events?token=      amoCRM webhook

const tariffs = createCollection('tariffs');
const clean = (v, max = 120) => String(v ?? '').trim().slice(0, max);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);
const FORMATS = ['online', 'offline'];

// ---------------------------------------------------------------- who is who
const activeUsers = () => listUsers().filter((u) => u.active !== false);
export function trialAdminIds(sales = loadSales()) {
  const users = activeUsers();
  const valid = new Set(users.map((u) => u.id));
  const first = users.find((u) => u.role === 'administrator')?.id || null;
  const offline = valid.has(sales.trialAdmins?.offline) ? sales.trialAdmins.offline : first;
  const online = valid.has(sales.trialAdmins?.online) ? sales.trialAdmins.online : offline;
  return { online, offline };
}
// Who sees an operator's conversion numbers: the administrators and the people with the general report, until the manager picks.
export function conversionViewerIds(cfg = loadConfig(), sales = loadSales()) {
  const valid = new Set(activeUsers().map((u) => u.id));
  if (Array.isArray(sales.reportViewers)) return sales.reportViewers.filter((id) => valid.has(id));
  return [...new Set([...activeUsers().filter((u) => u.role === 'administrator').map((u) => u.id), ...accessIds(cfg)])];
}
function viewer(req) {
  const cfg = loadConfig(); const sales = loadSales(); const id = req.auth.sub;
  const admins = trialAdminIds(sales);
  return {
    id, cfg, sales,
    manager: accessIds(cfg).includes(id),
    seller: cfg.kpi[id]?.mode === 'sales' || cfg.assignments[id] === SELLER_CAT,
    adminOnline: admins.online === id, adminOffline: admins.offline === id,
    conversion: conversionViewerIds(cfg, sales).includes(id),
  };
}
const canMark = (v, lead) => v.manager || (lead.format === 'online' ? v.adminOnline : v.adminOffline);
const canSee = (v, lead) => v.manager || (v.seller && lead.sellerId === v.id) || canMark(v, lead);
const stamp = (lead, stage, by) => ({ ...lead, stage, stageHistory: [...(lead.stageHistory || []), { stage, at: new Date().toISOString(), by }] });
// A repeated phone number: every lead after the first one with that number (KPI counts it once).
const dup = (list, lead) => {
  const key = S.normalizePhone(lead.phone);
  return list.some((x) => x.id !== lead.id && S.normalizePhone(x.phone) === key && (x.createdIso || '') < (lead.createdIso || ''));
};
function courseOf(body) {
  const list = tariffs.list();
  const t = list.find((x) => x.id === body.courseId) || list.find((x) => x.name === body.courseName);
  return t ? { courseName: t.name, coursePrice: (t.currency || 'UZS') === 'UZS' ? Number(t.price) || 0 : 0 } : { courseName: clean(body.courseName, 80), coursePrice: 0 };
}
const ready = (v, list) => list.map((l) => ({
  id: l.id, name: l.name, phone: l.phone, format: l.format, courseName: l.courseName, coursePrice: l.coursePrice, sellerId: l.sellerId, sellerName: findById(l.sellerId)?.name || '',
  source: l.source || 'manual', stage: l.stage, createdAt: l.createdAt, trialDate: l.trialDate || null, attended: l.attended ?? null, registeredAt: l.registeredAt || null, firstPayment: l.firstPayment || null,
  duplicate: dup(list, l), canSetStage: (v.manager || (v.seller && l.sellerId === v.id)) && S.canSellerSet(l.stage), canMark: canMark(v, l), auto: Boolean(l.autoPaid || l.autoRegistered),
}));

// ---------------------------------------------------------------- integrations storage
// The secrets (webhook address, long-lived key, API key) stay on the server; the page only ever sees a masked copy.
const IKEY = 'salesIntegrations';
export const SERVICES = ['bitrix24', 'amocrm', 'api'];
const loadInt = () => { const s = getSetting(IKEY); return s && typeof s === 'object' ? s : {}; };
const saveInt = (v) => setSetting(IKEY, v);
const token = () => randomBytes(18).toString('hex');
// Only the shape of a secret is shown back: a few characters at each end, never the middle.
const mask = (s) => (!s ? '' : s.length < 14 ? '••••' : `${s.slice(0, 3)}…${s.slice(-4)}`);
const maskUrl = (u) => (!u ? '' : u.replace(/(\/rest\/\d+\/)([A-Za-z0-9]+)/, (_m, a, b) => `${a}••••${b.slice(-4)}`));
const safeEqual = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && timingSafeEqual(x, y); };
const BITRIX_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.bitrix24\.[a-z]{2,4}\/rest\/\d+\/[A-Za-z0-9]{8,}\/?$/;
// Tests talk to a local stand-in for the other system: only when the server's own environment names its address.
const TEST_ORIGIN = process.env.INTEGRATION_TEST_ORIGIN || '';
const amoBase = (c) => (TEST_ORIGIN ? `${TEST_ORIGIN}/amo` : `https://${c.subdomain}.amocrm.ru`);
const bitrixUrlOk = (u) => BITRIX_RE.test(u) || Boolean(TEST_ORIGIN && u.startsWith(`${TEST_ORIGIN}/rest/`));
const AMO_SUB_RE = /^[a-z0-9-]+$/;
export const EXTERNAL_STAGES = ['NEW', 'TRIAL_SET', 'JUNK'];

function publicView(key, c = {}) {
  const base = { key, status: c.status === 'on' ? 'on' : 'off', connectedAt: c.connectedAt || '', connectedBy: c.connectedBy || '' };
  if (key === 'bitrix24') return { ...base, method: c.method || 'webhook', entity: c.entity || 'lead', urlMasked: maskUrl(c.url), stageMap: c.stageMap || {}, userMap: c.userMap || {}, trialDateField: c.trialDateField || '', eventToken: c.eventToken || '', appTokenSet: Boolean(c.appToken), lastSyncAt: c.lastSyncAt || '', lastError: c.lastError || '' };
  if (key === 'amocrm') return { ...base, subdomain: c.subdomain || '', secretMasked: mask(c.secret), stageMap: c.stageMap || {}, userMap: c.userMap || {}, eventToken: c.eventToken || '', lastError: c.lastError || '' };
  return { ...base, apiKey: c.apiKey || '' };
}
const stageMapOk = (m) => m && typeof m === 'object' && Object.entries(m).every(([k, v]) => EXTERNAL_STAGES.includes(k) && typeof v === 'string' && v.length <= 60);

async function getJson(url, init = {}) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (!r.ok) throw new Error(`The other system answered ${r.status}`);
    return body;
  } finally { clearTimeout(timer); }
}
const bx = (c, method, params = {}) => getJson(`${c.url.replace(/\/?$/, '/')}${method}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) });

// Check the connection: Bitrix24 returns its lead statuses, amoCRM its pipelines.
export async function verifyConnection(key, c) {
  if (key === 'bitrix24') {
    if (!bitrixUrlOk(c.url || '')) throw new Error('The address looks wrong. Example: https://academy.bitrix24.uz/rest/1/abcd1234efgh5678/');
    const r = await bx(c, 'crm.status.list', { filter: { ENTITY_ID: 'STATUS' } });
    if (!r || !Array.isArray(r.result)) throw new Error('Bitrix24 did not return the list of stages');
    return { stages: r.result.map((s) => ({ id: s.STATUS_ID, name: s.NAME })) };
  }
  if (key === 'amocrm') {
    if (!AMO_SUB_RE.test(c.subdomain || '') || String(c.secret || '').length < 20) throw new Error('Enter the subdomain (for example academy) and the long-lived key');
    const r = await getJson(`${amoBase(c)}/api/v4/leads/pipelines`, { headers: { Authorization: `Bearer ${c.secret}` } });
    const pipes = r?._embedded?.pipelines;
    if (!Array.isArray(pipes)) throw new Error('amoCRM did not return the pipelines');
    return { stages: pipes.flatMap((p) => (p._embedded?.statuses || []).map((s) => ({ id: String(s.id), name: `${p.name} · ${s.name}` }))) };
  }
  throw new Error('This connection has nothing to check');
}

// ---------------------------------------------------------------- bringing a lead in from outside
function operatorFor(c, externalUser, email) {
  const users = activeUsers();
  if (email) { const u = users.find((x) => x.email.toLowerCase() === String(email).toLowerCase()); if (u) return u.id; }
  const map = c?.userMap || {};
  const hit = Object.entries(map).find(([, ext]) => ext && String(ext) === String(externalUser));
  return hit && users.some((u) => u.id === hit[0]) ? hit[0] : null;
}
function stageFrom(c, external) {
  const map = c?.stageMap || {};
  const hit = Object.entries(map).find(([, v]) => v && String(v) === String(external));
  return hit ? hit[0] : null;
}
// Insert or update the lead that has this source + external id. A stage that only an admin may set is never overwritten from outside.
export function upsertExternalLead({ source, externalId, sellerId, name, phone, courseName, stage, trialDate, format }) {
  const phoneOk = S.normalizePhone(phone).length >= 9;
  if (!name || !phoneOk) return { error: 'Name and a full phone number are required' };
  if (!sellerId) return { error: 'No operator is matched to this lead' };
  if (!EXTERNAL_STAGES.includes(stage)) return { error: `Stage must be one of ${EXTERNAL_STAGES.join(', ')}` };
  const course = courseOf({ courseName });
  const now = new Date().toISOString();
  const existing = externalId ? leads.list().find((l) => l.source === source && l.externalId === String(externalId)) : null;
  if (existing) {
    const adminOwned = ['ATTENDED', 'NO_SHOW', 'PAID'].includes(existing.stage);
    let next = { ...existing, name, phone: existing.phone || phone, sellerId: existing.sellerId };
    if (!adminOwned) {
      if (stage !== existing.stage) next = stamp(next, stage, `ext:${source}`);
      if (stage === 'TRIAL_SET') next.trialDate = trialDate || existing.trialDate || todayIso();
    }
    const row = leads.update(existing.id, next);
    return { lead: row, created: false };
  }
  const lead = { source, externalId: externalId ? String(externalId) : null, sellerId, name: clean(name, 120), phone: clean(phone, 30), format: FORMATS.includes(format) ? format : 'offline', ...course, day: tashkentDay(now),
    stage, stageHistory: [{ stage, at: now, by: `ext:${source}` }], trialDate: stage === 'TRIAL_SET' ? (trialDate || todayIso()) : null, attended: null, attendedBy: null, registeredAt: null, firstPayment: null };
  return { lead: leads.create(lead), created: true };
}

// Bitrix24: ask it for the lead itself, so the page of an event never has to be trusted for names or phones.
async function pullBitrixLead(c, id) {
  const r = await bx(c, 'crm.lead.get', { id });
  const f = r?.result; if (!f) throw new Error('Bitrix24 did not return the lead');
  const phone = Array.isArray(f.PHONE) ? f.PHONE[0]?.VALUE : '';
  const stage = stageFrom(c, f.STATUS_ID);
  if (!stage) return { skipped: 'stage' };
  const trial = c.trialDateField && f[c.trialDateField] ? String(f[c.trialDateField]).slice(0, 10) : '';
  return upsertExternalLead({ source: 'bitrix24', externalId: f.ID, sellerId: operatorFor(c, f.ASSIGNED_BY_ID), name: [f.NAME, f.LAST_NAME].filter(Boolean).join(' ') || f.TITLE, phone, courseName: '', stage, trialDate: validDate(trial) ? trial : '' });
}
export async function syncBitrix() {
  const all = loadInt(); const c = all.bitrix24;
  if (!c || c.status !== 'on' || !c.url) return { synced: 0 };
  let n = 0; let err = '';
  try {
    const ids = Object.values(c.stageMap || {}).filter(Boolean);
    const r = await bx(c, 'crm.lead.list', { filter: { STATUS_ID: ids, '>=DATE_MODIFY': new Date(Date.now() - 3 * 86400000).toISOString() }, select: ['ID'], order: { ID: 'DESC' } });
    for (const row of (r?.result || []).slice(0, 200)) { const x = await pullBitrixLead(c, row.ID); if (x.lead) n += 1; }
  } catch (e) { err = e.message; }
  const again = loadInt(); again.bitrix24 = { ...again.bitrix24, lastSyncAt: new Date().toISOString(), lastError: err }; saveInt(again);
  return { synced: n, error: err };
}

// amoCRM sends form-encoded `leads[add][0][id]=..&leads[status][0][status_id]=..&leads[status][0][responsible_user_id]=..`
function amoEvents(body) {
  const out = [];
  for (const kind of ['add', 'status']) {
    const list = body?.leads?.[kind];
    for (const x of Array.isArray(list) ? list : Object.values(list || {})) if (x?.id) out.push({ id: String(x.id), status: String(x.status_id ?? ''), user: String(x.responsible_user_id ?? ''), name: x.name || '' });
  }
  return out;
}
async function pullAmoLead(c, ev) {
  let name = ev.name; let phone = '';
  try {
    const l = await getJson(`${amoBase(c)}/api/v4/leads/${ev.id}?with=contacts`, { headers: { Authorization: `Bearer ${c.secret}` } });
    name = name || l?.name || '';
    const cid = l?._embedded?.contacts?.[0]?.id;
    if (cid) {
      const ct = await getJson(`${amoBase(c)}/api/v4/contacts/${cid}`, { headers: { Authorization: `Bearer ${c.secret}` } });
      phone = (ct?.custom_fields_values || []).find((f) => f.field_code === 'PHONE')?.values?.[0]?.value || '';
      name = ct?.name || name;
    }
  } catch { /* the event itself still carries the status and the operator */ }
  const stage = stageFrom(c, ev.status) || (ev.status ? null : 'NEW');
  if (!stage) return { skipped: 'stage' };
  return upsertExternalLead({ source: 'amocrm', externalId: ev.id, sellerId: operatorFor(c, ev.user), name, phone, courseName: '', stage });
}

export function registerSalesRoutes(app) {
  const manager = (req, res, next) => (accessIds().includes(req.auth.sub) ? next() : bad(res, 'You do not have permission to do that', 403));
  const gate = [requireAuth, manager];

  app.get('/api/sales/context', requireAuth, (req, res) => {
    const v = viewer(req);
    const cfg = v.cfg;
    res.json({
      manager: v.manager, seller: v.seller, adminOnline: v.adminOnline, adminOffline: v.adminOffline, conversion: v.conversion,
      trialAdmins: trialAdminIds(v.sales), viewers: conversionViewerIds(cfg, v.sales),
      sellers: Object.entries(cfg.assignments).filter(([id, c]) => c === SELLER_CAT || cfg.kpi[id]?.mode === 'sales').map(([id]) => ({ id, name: findById(id)?.name || '' })),
      courses: tariffs.list().map((t) => ({ id: t.id, name: t.name, price: t.price, currency: t.currency || 'UZS' })),
      users: activeUsers().map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role })),
      stages: S.STAGES.map((s) => ({ code: s.code, name: s.name, owner: s.owner })), sellerStages: S.SELLER_STAGES, today: todayIso(),
    });
  });

  app.get('/api/sales/leads', requireAuth, (req, res) => {
    const v = viewer(req);
    let list = effectiveLeads().filter((l) => canSee(v, l));
    if (req.query.seller) list = list.filter((l) => l.sellerId === String(req.query.seller));
    if (/^\d{4}-\d{2}$/.test(req.query.month || '')) list = list.filter((l) => (l.createdAt || '').startsWith(req.query.month) || (l.trialDate || '').startsWith(req.query.month) || (l.firstPayment?.date || '').startsWith(req.query.month));
    list.sort((a, b) => (b.trialDate || b.createdAt).localeCompare(a.trialDate || a.createdAt));
    res.json({ items: ready(v, list) });
  });

  app.post('/api/sales/leads', requireAuth, (req, res) => {
    const v = viewer(req); const b = req.body || {};
    if (!v.manager && !v.seller) return bad(res, 'Only operators can add trial students', 403);
    const sellerId = v.manager && b.sellerId ? String(b.sellerId) : v.id;
    if (!activeUsers().some((u) => u.id === sellerId)) return bad(res, 'Pick the operator');
    const name = clean(b.name); const phone = clean(b.phone, 30);
    if (!name || !phone) return bad(res, 'Enter the name and the phone');
    if (S.normalizePhone(phone).length < 9) return bad(res, 'The phone number is not complete');
    const stage = S.canSellerSet(b.stage) ? b.stage : 'TRIAL_SET';
    const trialDate = b.trialDate ? String(b.trialDate) : null;
    if (trialDate && !validDate(trialDate)) return bad(res, 'Enter a valid trial day');
    if (stage === 'TRIAL_SET' && !trialDate) return bad(res, 'Set the trial day');
    const now = new Date().toISOString();
    const row = leads.create({ source: 'manual', externalId: null, sellerId, name, phone, format: FORMATS.includes(b.format) ? b.format : 'offline', ...courseOf(b), day: tashkentDay(now),
      stage, stageHistory: [{ stage, at: now, by: v.id }], trialDate: stage === 'TRIAL_SET' || trialDate ? trialDate : null, attended: null, attendedBy: null, registeredAt: null, firstPayment: null });
    res.status(201).json({ item: ready(v, effectiveLeads().filter((l) => l.id === row.id))[0] });
  });

  const load = (req, res) => {
    const lead = leads.get(req.params.id);
    if (!lead) { bad(res, 'Lead not found', 404); return null; }
    const v = viewer(req);
    const eff = effectiveLeads().find((l) => l.id === lead.id);
    if (!canSee(v, eff)) { bad(res, 'You do not have permission to do that', 403); return null; }
    return { lead, eff, v };
  };
  const done = (req, res, id, code = 200) => { const v = viewer(req); res.status(code).json({ item: ready(v, effectiveLeads().filter((l) => l.id === id))[0] }); };

  app.patch('/api/sales/leads/:id', requireAuth, (req, res) => {
    const c = load(req, res); if (!c) return;
    const { lead, v } = c; const b = req.body || {};
    if (!(v.manager || (v.seller && lead.sellerId === v.id))) return bad(res, 'Only the operator of this lead can change it', 403);
    let next = { ...lead };
    if (b.stage !== undefined) {
      if (!S.canSellerSet(b.stage) || !S.canSellerSet(lead.stage)) return bad(res, 'This stage is set by the responsible admin');
      if (b.stage === 'TRIAL_SET' && !next.trialDate && !b.trialDate) next.trialDate = todayIso();
      next = stamp(next, b.stage, v.id);
    }
    if (b.trialDate !== undefined) {
      if (b.trialDate && !validDate(String(b.trialDate))) return bad(res, 'Enter a valid trial day');
      next.trialDate = b.trialDate ? String(b.trialDate) : null;
    }
    leads.update(lead.id, next); done(req, res, lead.id);
  });

  const adminGate = (req, res) => {
    const c = load(req, res); if (!c) return null;
    if (!canMark(c.v, c.lead)) { bad(res, 'Only the responsible admin of this trial can do that', 403); return null; }
    return c;
  };
  app.post('/api/sales/leads/:id/trial', requireAuth, (req, res) => {
    const c = adminGate(req, res); if (!c) return;
    if (typeof req.body?.attended !== 'boolean') return bad(res, 'Say whether the student came');
    if (!c.lead.trialDate) return bad(res, 'The trial day is not set');
    if (c.lead.trialDate > todayIso()) return bad(res, 'The trial day has not come yet');
    const next = stamp({ ...c.lead, attended: req.body.attended, attendedBy: c.v.id }, req.body.attended ? 'ATTENDED' : 'NO_SHOW', c.v.id);
    leads.update(c.lead.id, next); done(req, res, c.lead.id);
  });
  app.post('/api/sales/leads/:id/register', requireAuth, (req, res) => {
    const c = adminGate(req, res); if (!c) return;
    if (c.lead.attended !== true) return bad(res, 'The student must have come to the trial first');
    leads.update(c.lead.id, { registeredAt: todayIso(), stageHistory: [...(c.lead.stageHistory || []), { stage: 'REGISTERED', at: new Date().toISOString(), by: c.v.id }] });
    done(req, res, c.lead.id);
  });
  app.post('/api/sales/leads/:id/payment', requireAuth, (req, res) => {
    const c = adminGate(req, res); if (!c) return;
    const amount = Number(req.body?.amount); const date = String(req.body?.date || '');
    if (!Number.isSafeInteger(amount) || amount <= 0) return bad(res, 'Enter the amount');
    if (!validDate(date) || date > todayIso()) return bad(res, 'Enter the day of the payment');
    if (c.lead.attended !== true && !c.lead.firstPayment) return bad(res, 'The student must have come to the trial first');
    const next = stamp({ ...c.lead, firstPayment: { amount, date, by: c.v.id }, registeredAt: c.lead.registeredAt || date }, 'PAID', c.v.id);
    leads.update(c.lead.id, next); done(req, res, c.lead.id);
  });
  app.delete('/api/sales/leads/:id', ...gate, (req, res) => { leads.remove(req.params.id); res.status(204).end(); });

  app.get('/api/sales/seller/:id', requireAuth, (req, res) => {
    const v = viewer(req); const id = req.params.id; const kpi = v.cfg.kpi[id];
    if (!(v.manager || v.id === id)) return bad(res, 'You do not have permission to do that', 403);
    if (kpi?.mode !== 'sales') return bad(res, 'This person is not an operator', 404);
    const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : todayIso().slice(0, 7);
    res.json(sellerCard(kpi, id, month, { withConversion: v.conversion }));
  });

  // ---- manager settings
  app.put('/api/sales/trial-admins', ...gate, (req, res) => {
    const valid = new Set(activeUsers().map((u) => u.id)); const b = req.body || {};
    for (const k of ['online', 'offline']) if (b[k] && !valid.has(b[k])) return bad(res, 'Pick people from the list');
    const s = loadSales(); s.trialAdmins = { online: b.online || null, offline: b.offline || null }; saveSales(s);
    res.json({ trialAdmins: trialAdminIds(s) });
  });
  app.put('/api/sales/viewers', ...gate, (req, res) => {
    const valid = new Set(activeUsers().map((u) => u.id));
    if (!Array.isArray(req.body?.ids) || req.body.ids.some((id) => !valid.has(id))) return bad(res, 'Pick people from the list');
    const s = loadSales(); s.reportViewers = [...new Set(req.body.ids)]; saveSales(s);
    res.json({ viewers: conversionViewerIds(loadConfig(), s) });
  });
  app.put('/api/sales/goal/:id', ...gate, (req, res) => {
    const cfg = loadConfig(); const k = cfg.kpi[req.params.id];
    if (k?.mode !== 'sales') return bad(res, 'This person is not an operator', 404);
    const n = (v) => (v === null || v === '' || v === undefined ? null : Math.max(0, Math.round(Number(v)) || 0));
    k.dailyGoal = { enabled: req.body?.enabled !== false, trial: n(req.body?.trial), sale: n(req.body?.sale) };
    saveConfig(cfg); res.json({ dailyGoal: k.dailyGoal });
  });

  // ---- connections (manager)
  const base = (req) => `${req.protocol}://${req.get('host')}`;
  app.get('/api/integrations', ...gate, (req, res) => {
    const all = loadInt();
    res.json({ base: base(req), items: SERVICES.map((k) => publicView(k, all[k])), stages: EXTERNAL_STAGES, operators: Object.entries(loadConfig().assignments).filter(([, c]) => c === SELLER_CAT).map(([id]) => ({ id, name: findById(id)?.name || '' })) });
  });
  app.post('/api/integrations/:key/verify', ...gate, async (req, res) => {
    const key = req.params.key; if (!SERVICES.includes(key)) return bad(res, 'Unknown connection', 404);
    const saved = loadInt()[key] || {}; const b = req.body || {};
    try {
      const r = await verifyConnection(key, { ...saved, url: clean(b.url, 300) || saved.url, subdomain: clean(b.subdomain, 60) || saved.subdomain, secret: clean(b.secret, 600) || saved.secret });
      res.json({ ok: true, ...r });
    } catch (e) { res.status(422).json({ ok: false, error: e.name === 'AbortError' ? 'The other system did not answer in time' : e.message }); }
  });
  app.put('/api/integrations/:key', ...gate, async (req, res) => {
    const key = req.params.key; if (!SERVICES.includes(key)) return bad(res, 'Unknown connection', 404);
    const all = loadInt(); const cur = all[key] || {}; const b = req.body || {};
    const next = { ...cur, status: 'on', connectedAt: cur.connectedAt || new Date().toISOString(), connectedBy: findById(req.auth.sub)?.name || '' };
    if (key !== 'api') {
      if (b.stageMap !== undefined) { if (!stageMapOk(b.stageMap)) return bad(res, 'Check the stage codes'); next.stageMap = Object.fromEntries(Object.entries(b.stageMap).filter(([, v]) => v)); }
      if (b.userMap !== undefined) {
        const ids = new Set(activeUsers().map((u) => u.id));
        if (!b.userMap || typeof b.userMap !== 'object' || Object.entries(b.userMap).some(([id, v]) => !ids.has(id) || String(v).length > 40)) return bad(res, 'Check the operators');
        next.userMap = Object.fromEntries(Object.entries(b.userMap).filter(([, v]) => v));
      }
      next.eventToken = cur.eventToken || token();
    }
    if (key === 'bitrix24') {
      const url = clean(b.url, 300);
      if (url) { if (!bitrixUrlOk(url)) return bad(res, 'The address looks wrong. Example: https://academy.bitrix24.uz/rest/1/abcd1234efgh5678/'); next.url = url; }
      if (!next.url) return bad(res, 'Enter the webhook address');
      if (b.appToken !== undefined) next.appToken = clean(b.appToken, 80);
      if (b.trialDateField !== undefined) next.trialDateField = /^[A-Z0-9_]{0,60}$/.test(String(b.trialDateField)) ? String(b.trialDateField) : '';
      next.method = 'webhook'; next.entity = 'lead';
    }
    if (key === 'amocrm') {
      const sub = clean(b.subdomain, 60); const secret = clean(b.secret, 600);
      if (sub) { if (!AMO_SUB_RE.test(sub)) return bad(res, 'Enter the subdomain, for example academy'); next.subdomain = sub; }
      if (secret) { if (secret.length < 20) return bad(res, 'The key looks too short'); next.secret = secret; }
      if (!next.subdomain || !next.secret) return bad(res, 'Enter the subdomain and the long-lived key');
    }
    if (key === 'api') { next.apiKey = b.newKey || !cur.apiKey ? token() : cur.apiKey; }
    all[key] = next; saveInt(all);
    res.json({ item: publicView(key, next) });
  });
  app.delete('/api/integrations/:key', ...gate, (req, res) => {
    const key = req.params.key; if (!SERVICES.includes(key)) return bad(res, 'Unknown connection', 404);
    const all = loadInt(); all[key] = { status: 'off', eventToken: all[key]?.eventToken, apiKey: all[key]?.apiKey }; saveInt(all); res.status(204).end();
  });
  app.post('/api/integrations/bitrix24/sync', ...gate, async (_req, res) => res.json(await syncBitrix()));

  // ---- the doors other systems knock on (no login: a key or a token in the address)
  app.post('/api/integrations/leads', (req, res) => {
    const c = loadInt().api;
    const m = /^Bearer (.+)$/.exec(req.get('authorization') || '');
    if (!c || c.status !== 'on' || !m || !safeEqual(m[1], c.apiKey)) return bad(res, 'The key is wrong or the connection is off', 401);
    const b = req.body || {};
    const sellerId = operatorFor(null, '', b.operator_email);
    const r = upsertExternalLead({ source: 'api', externalId: b.external_id, sellerId, name: clean(b.name), phone: clean(b.phone, 30), courseName: clean(b.course, 80), stage: String(b.stage || 'NEW').toUpperCase(), trialDate: validDate(String(b.trial_date || '')) ? String(b.trial_date) : '', format: b.format });
    if (r.error) return bad(res, r.error, 422);
    res.status(r.created ? 201 : 200).json({ id: r.lead.id, created: r.created });
  });
  app.post('/api/integrations/bitrix24/events', async (req, res) => {
    const c = loadInt().bitrix24;
    if (!c || c.status !== 'on' || !safeEqual(req.query.token, c.eventToken)) return bad(res, 'Unknown address', 401);
    const appToken = req.body?.auth?.application_token;
    if (c.appToken && !safeEqual(appToken, c.appToken)) return bad(res, 'Unknown sender', 401);
    const id = req.body?.data?.FIELDS?.ID;
    if (!id) return res.json({ ok: true, ignored: true });
    try { const r = await pullBitrixLead(c, id); res.json({ ok: true, lead: Boolean(r.lead), skipped: r.skipped || r.error || null }); }
    catch (e) { res.status(502).json({ ok: false, error: e.message }); }
  });
  app.post('/api/integrations/amocrm/events', async (req, res) => {
    const c = loadInt().amocrm;
    if (!c || c.status !== 'on' || !safeEqual(req.query.token, c.eventToken)) return bad(res, 'Unknown address', 401);
    let n = 0;
    for (const ev of amoEvents(req.body)) { const r = await pullAmoLead(c, ev); if (r.lead) n += 1; }
    res.json({ ok: true, leads: n });
  });
}

// Bitrix24 sends events at once; this hourly sweep catches the ones that got lost.
export function startSalesSync() {
  const t = setInterval(() => { syncBitrix().catch(() => {}); }, 60 * 60 * 1000);
  t.unref?.();
}
