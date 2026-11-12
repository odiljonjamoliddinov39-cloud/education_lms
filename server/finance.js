import { randomUUID } from 'node:crypto';
import { createCollection } from './collection.js';
import { requireAuth, requirePermission } from './auth.js';
import { getSetting, setSetting } from './settings.js';
import { listUsers, findById } from './store.js';
import { groups, students, groupStatus } from './entities.js';
import { LEVELS } from './levels.js';
import { sendXlsx } from './exportXlsx.js';

// Finance: what each staff member earns in a month.
//
// Settings (kept in the `financeSettings` setting, edited on the Finance page):
//   cats     the staff categories (e.g. Teachers, Manager, Administrator)
//   members  [{ id, name, userId, cat, kpi }] — userId links a member to a login
//            account, which is how a teacher is tied to their groups
//   kpi      { mode, fixed, fixedActive, perStudent, rules }
//     mode 'payment'  a percent of the payments received in the member's groups; the
//                     percent comes from the first rule whose levels and tariffs
//                     contain the group's level and tariff
//     mode 'creation' perStudent for every student the member added that month
//     mode 'none'     nothing but the fixed salary
//     fixed           a monthly salary, paid when fixedActive is on (every mode)
//
// The report counts the cash entries recorded in Students & Payments (a voided one
// is not money received). A group's payment is split equally between the group's
// teachers. Groups switched off are left out; a group with start/end dates counts
// on the day the payment was made.

const cashTx = createCollection('cashTransactions');
const tariffs = createCollection('tariffs');

const MODES = ['creation', 'payment', 'none'];
const MAX_MONEY = 10_000_000_000;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const KEY = 'financeSettings';

const clean = (v, max = 80) => String(v ?? '').trim().slice(0, max);
const norm = (s) => String(s || '').trim().toLowerCase();
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);
const todayMonth = () => tashkentDay(new Date().toISOString()).slice(0, 7);
const wholeMoney = (v, label) => {
  const n = Number(v ?? 0);
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_MONEY) return { error: `${label} must be a whole number between 0 and ${MAX_MONEY.toLocaleString('en-US')}` };
  return { value: n };
};

export function loadFinanceSettings() {
  const s = getSetting(KEY);
  return s && Array.isArray(s.cats) && Array.isArray(s.members) ? s : { cats: [], members: [] };
}

// ---------- validating what the Finance page saves ----------
function validateKpi(raw) {
  const kpi = raw && typeof raw === 'object' ? raw : {};
  const mode = MODES.includes(kpi.mode) ? kpi.mode : 'none';
  const fixed = wholeMoney(kpi.fixed, 'The fixed salary');
  if (fixed.error) return { error: fixed.error };
  const perStudent = wholeMoney(kpi.perStudent, 'The amount per student');
  if (perStudent.error) return { error: perStudent.error };
  const tariffIds = new Set(tariffs.list().map((t) => t.id));
  const rules = [];
  if (mode === 'payment') {
    if (!Array.isArray(kpi.rules) || kpi.rules.length > 30) return { error: 'A person can have at most 30 percent rules' };
    for (const r of kpi.rules) {
      const percent = Number(r?.percent);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) return { error: 'A percent must be a number from 0 to 100' };
      const levels = [...new Set((Array.isArray(r.levels) ? r.levels : []).map(String))];
      if (!levels.length || levels.some((l) => !LEVELS.includes(l))) return { error: `Every rule needs at least one level from: ${LEVELS.join(', ')}` };
      const ids = [...new Set((Array.isArray(r.tariffIds) ? r.tariffIds : []).map(String))];
      if (!ids.length || ids.some((id) => !tariffIds.has(id))) return { error: 'Every rule needs at least one existing tariff' };
      rules.push({ percent: Math.round(percent * 100) / 100, levels, tariffIds: ids });
    }
  }
  return { kpi: { mode, fixed: fixed.value, fixedActive: Boolean(kpi.fixedActive), perStudent: perStudent.value, rules } };
}

export function validateFinanceSettings(body) {
  if (!body || typeof body !== 'object') return { error: 'Nothing to save' };
  if (!Array.isArray(body.cats) || body.cats.length > 30) return { error: 'There can be at most 30 categories' };
  const cats = [];
  for (const c of body.cats) {
    const name = clean(c, 40);
    if (!name) return { error: 'A category needs a name' };
    if (cats.some((x) => norm(x) === norm(name))) return { error: `Category "${name}" is listed twice` };
    cats.push(name);
  }
  if (!Array.isArray(body.members) || body.members.length > 300) return { error: 'There can be at most 300 people' };
  const userIds = new Set(listUsers().map((u) => u.id));
  const ids = new Set();
  const linked = new Set();
  const members = [];
  for (const m of body.members) {
    const name = clean(m?.name);
    if (!name) return { error: 'Every person needs a name' };
    const id = clean(m?.id, 80) || randomUUID();
    if (ids.has(id)) return { error: 'The same person is listed twice' };
    ids.add(id);
    const userId = clean(m?.userId, 80);
    if (userId && !userIds.has(userId)) return { error: `"${name}" is linked to an account that no longer exists` };
    if (userId && linked.has(userId)) return { error: `Two people are linked to the same account (${name})` };
    if (userId) linked.add(userId);
    const cat = cats.find((c) => norm(c) === norm(m?.cat));
    if (!cat) return { error: `"${name}" needs a category from the list` };
    const k = validateKpi(m.kpi);
    if (k.error) return { error: `${name}: ${k.error}` };
    members.push({ id, name, userId, cat, kpi: k.kpi, ...(m.sourceId ? { sourceId: clean(m.sourceId, 120) } : {}) });
  }
  return { settings: { cats, members } };
}

// ---------- importing a KPI settings file ----------
// The file comes from the academy's old KPI sheet: { cats, members, assignments, kpi, tariffs, levels }.
// People are matched to login accounts (by email for "account-<email>", else by name) and tariffs to
// the real tariffs (by name, else by price). Anything that cannot be matched is reported.
export function importKpiFile(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.members) || typeof data.kpi !== 'object' || !data.kpi) {
    return { error: 'This does not look like a KPI settings file' };
  }
  const users = listUsers();
  const byEmail = new Map(users.map((u) => [norm(u.email), u]));
  const realTariffs = tariffs.list();
  const tariffMap = new Map(); // file tariff name -> { tariffId, matchedBy }
  const fileTariffs = Array.isArray(data.tariffs) ? data.tariffs : [];
  for (const ft of fileTariffs) {
    const name = clean(ft?.name);
    if (!name) continue;
    let hit = realTariffs.find((t) => norm(t.name) === norm(name));
    let by = 'name';
    if (!hit) {
      const same = realTariffs.filter((t) => Number.isFinite(Number(ft.price)) && t.price === Number(ft.price));
      if (same.length === 1) { hit = same[0]; by = 'price'; }
    }
    tariffMap.set(norm(name), hit ? { tariffId: hit.id, tariffName: hit.name, matchedBy: by } : { tariffId: '', tariffName: '', matchedBy: null, price: ft.price });
  }
  const lookupTariff = (name) => {
    const k = norm(name);
    if (tariffMap.has(k)) return tariffMap.get(k);
    const hit = realTariffs.find((t) => norm(t.name) === k);
    return hit ? { tariffId: hit.id, tariffName: hit.name, matchedBy: 'name' } : { tariffId: '', tariffName: '', matchedBy: null };
  };
  const cats = [];
  const addCat = (c) => { const n = clean(c, 40); if (n && !cats.some((x) => norm(x) === norm(n))) cats.push(n); return cats.find((x) => norm(x) === norm(n)); };
  for (const c of Array.isArray(data.cats) ? data.cats : []) addCat(c);
  const droppedLevels = new Set();
  const droppedTariffs = new Set();
  const used = new Set();
  const members = [];
  for (const rawId of data.members) {
    const sourceId = clean(rawId, 120);
    if (!sourceId) continue;
    let user = null;
    let matchedBy = null;
    if (sourceId.startsWith('account-')) {
      const email = sourceId.slice('account-'.length);
      user = byEmail.get(norm(email)) || null;
      if (user) matchedBy = 'email';
    } else {
      const token = norm(sourceId);
      const hits = users.filter((u) => norm(u.name).split(/\s+/).includes(token));
      if (hits.length === 1) { user = hits[0]; matchedBy = 'name'; }
    }
    if (user && used.has(user.id)) { user = null; matchedBy = null; } // one account, one person
    if (user) used.add(user.id);
    const name = user?.name || (sourceId.startsWith('account-') ? sourceId.slice(8).split('@')[0] : sourceId.charAt(0).toUpperCase() + sourceId.slice(1));
    const cat = addCat(data.assignments?.[rawId]) || cats[0] || addCat('Staff');
    const k = data.kpi[rawId] || {};
    const rules = [];
    if (k.mode === 'payment') {
      for (const r of Array.isArray(k.rules) ? k.rules : []) {
        const levels = (Array.isArray(r.levels) ? r.levels : []).filter((l) => (LEVELS.includes(l) ? true : (droppedLevels.add(l), false)));
        const ids = [];
        for (const tn of Array.isArray(r.tariffs) ? r.tariffs : []) {
          const hit = lookupTariff(tn);
          if (hit.tariffId) { if (!ids.includes(hit.tariffId)) ids.push(hit.tariffId); } else droppedTariffs.add(String(tn));
        }
        if (levels.length && ids.length) rules.push({ percent: Number(r.percent) || 0, levels, tariffIds: ids });
      }
    }
    members.push({
      id: randomUUID(), name, userId: user?.id || '', cat, sourceId,
      kpi: { mode: MODES.includes(k.mode) ? k.mode : 'none', fixed: Math.max(0, Math.round(Number(k.fixed) || 0)), fixedActive: Boolean(k.fixedActive), perStudent: Math.max(0, Math.round(Number(k.perStudent) || 0)), rules },
      matchedBy,
    });
  }
  return {
    cats, members,
    tariffs: [...tariffMap.entries()].map(([k, v]) => ({ name: fileTariffs.find((t) => norm(t.name) === k)?.name || k, price: fileTariffs.find((t) => norm(t.name) === k)?.price ?? null, ...v })),
    dropped: { levels: [...droppedLevels], tariffs: [...droppedTariffs] },
  };
}

// ---------- the monthly report ----------
export function buildFinanceReport(month, settings = loadFinanceSettings()) {
  const userById = new Map(listUsers().map((u) => [u.id, u]));
  const groupById = new Map(groups.list().map((g) => [g.id, g]));
  const tariffById = new Map(tariffs.list().map((t) => [t.id, t]));
  const dateOf = (t) => t.createdDate || (t.createdAt ? tashkentDay(t.createdAt) : '');
  const monthTx = cashTx.list().filter((t) => !t.voidedAt && dateOf(t).slice(0, 7) === month);
  const studentRows = students.list();
  let skippedCurrency = 0;
  const catOrder = new Map(settings.cats.map((c, i) => [c, i]));

  const rows = settings.members.map((m) => {
    const kpi = m.kpi;
    const row = {
      id: m.id, name: m.name, cat: m.cat, userId: m.userId, linked: Boolean(m.userId && userById.has(m.userId)),
      mode: kpi.mode, fixedActive: kpi.fixedActive, fixed: kpi.fixedActive ? kpi.fixed : 0, kpi: 0, total: 0,
      base: 0, byRule: [], uncovered: { base: 0, payments: 0 }, payments: [], groups: [], created: 0, perStudent: kpi.perStudent,
    };
    if (kpi.mode === 'payment' && row.linked) {
      row.groups = groups.list().filter((g) => (g.teacherIds || []).includes(m.userId)).map((g) => ({ id: g.id, name: g.name, level: g.level || '' }));
      const sums = kpi.rules.map(() => ({ base: 0, raw: 0 }));
      for (const t of monthTx) {
        const g = groupById.get(t.groupId);
        if (!g || !(g.teacherIds || []).includes(m.userId)) continue;
        if (!groupStatus(g, dateOf(t)).active) continue;
        if ((t.currency || 'UZS') !== 'UZS') { skippedCurrency += 1; continue; }
        const teachers = (g.teacherIds || []).filter((id) => userById.has(id)).length || 1;
        const share = t.amount / teachers;
        const level = String(g.level || '').trim().toUpperCase();
        const idx = kpi.rules.findIndex((r) => r.levels.includes(level) && r.tariffIds.includes(g.tariffId));
        row.base += share;
        const line = {
          date: dateOf(t), student: t.studentName || '', group: g.name, level, tariff: tariffById.get(g.tariffId)?.name || '',
          amount: t.amount, share: Math.round(share), percent: idx >= 0 ? kpi.rules[idx].percent : null, earned: 0,
        };
        if (idx >= 0) { sums[idx].base += share; sums[idx].raw += (share * kpi.rules[idx].percent) / 100; line.earned = Math.round((share * kpi.rules[idx].percent) / 100); }
        else { row.uncovered.base += share; row.uncovered.payments += 1; }
        row.payments.push(line);
      }
      row.byRule = kpi.rules.map((r, i) => ({
        percent: r.percent, levels: r.levels, tariffNames: r.tariffIds.map((id) => tariffById.get(id)?.name).filter(Boolean),
        base: Math.round(sums[i].base), amount: Math.round(sums[i].raw),
      }));
      row.kpi = row.byRule.reduce((n, r) => n + r.amount, 0);
      row.base = Math.round(row.base);
      row.uncovered.base = Math.round(row.uncovered.base);
    }
    if (kpi.mode === 'creation' && row.linked) {
      row.created = studentRows.filter((s) => s.createdBy === m.userId && s.createdAt && tashkentDay(s.createdAt).slice(0, 7) === month).length;
      row.kpi = row.created * kpi.perStudent;
    }
    row.total = row.fixed + row.kpi;
    return row;
  }).sort((a, b) => (catOrder.get(a.cat) ?? 99) - (catOrder.get(b.cat) ?? 99) || a.name.localeCompare(b.name));

  const sum = (key) => rows.reduce((n, r) => n + r[key], 0);
  return {
    month, currency: 'UZS', cats: settings.cats, members: rows,
    summary: { fixed: sum('fixed'), kpi: sum('kpi'), total: sum('total'), people: rows.length },
    notes: {
      paymentsCounted: rows.reduce((n, r) => n + r.payments.length, 0), otherCurrencySkipped: skippedCurrency,
      unlinked: rows.filter((r) => !r.linked && r.mode !== 'none').map((r) => r.name),
      uncoveredBase: rows.reduce((n, r) => n + r.uncovered.base, 0),
    },
  };
}

export function registerFinanceRoutes(app) {
  const gate = [requireAuth, requirePermission('finance')];
  const monthParam = (req) => (ISO_MONTH.test(String(req.query.month || '')) ? String(req.query.month) : todayMonth());

  app.get('/api/finance/settings', ...gate, (_req, res) => {
    const settings = loadFinanceSettings();
    res.json({
      settings,
      users: listUsers().filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role })),
      tariffs: tariffs.list().map((t) => ({ id: t.id, name: t.name, price: t.price })),
      levels: LEVELS,
      modes: MODES,
    });
  });

  app.put('/api/finance/settings', ...gate, (req, res) => {
    const v = validateFinanceSettings(req.body);
    if (v.error) return res.status(400).json({ error: v.error });
    setSetting(KEY, { ...v.settings, updatedAt: new Date().toISOString(), updatedBy: findById(req.auth.sub)?.name || '' });
    res.json({ settings: loadFinanceSettings() });
  });

  // ?preview=1 only reports how the file would map; without it the file replaces the settings.
  app.post('/api/finance/import', ...gate, (req, res) => {
    const preview = req.query.preview === '1' || req.body?.preview === true;
    const result = importKpiFile(req.body?.data);
    if (result.error) return res.status(400).json({ error: result.error });
    if (!preview) {
      const v = validateFinanceSettings({ cats: result.cats, members: result.members });
      if (v.error) return res.status(400).json({ error: v.error });
      setSetting(KEY, { ...v.settings, updatedAt: new Date().toISOString(), updatedBy: findById(req.auth.sub)?.name || '' });
    }
    res.json({ preview, ...result });
  });

  app.get('/api/finance/report', ...gate, (req, res) => res.json(buildFinanceReport(monthParam(req))));

  app.get('/api/finance/report/export', ...gate, (req, res) => {
    const month = monthParam(req);
    const r = buildFinanceReport(month);
    const modeLabel = { payment: 'Percent of payments', creation: 'Per student added', none: 'Fixed only' };
    sendXlsx(res, `finance-${month}.xlsx`, [
      {
        name: 'Summary',
        columns: [
          { header: 'Category', key: 'cat', width: 18 }, { header: 'Name', key: 'name', width: 28 }, { header: 'KPI type', key: 'mode', width: 22 },
          { header: 'Payments in groups', key: 'base', width: 20 }, { header: 'Fixed salary', key: 'fixed', width: 16 },
          { header: 'KPI', key: 'kpi', width: 16 }, { header: 'Total', key: 'total', width: 16 },
        ],
        rows: r.members.map((m) => ({ cat: m.cat, name: m.name, mode: modeLabel[m.mode], base: m.base, fixed: m.fixed, kpi: m.kpi, total: m.total })),
      },
      {
        name: 'Payments',
        columns: [
          { header: 'Teacher', key: 'teacher', width: 28 }, { header: 'Date', key: 'date', width: 12 }, { header: 'Student', key: 'student', width: 26 },
          { header: 'Group', key: 'group', width: 24 }, { header: 'Level', key: 'level', width: 8 }, { header: 'Tariff', key: 'tariff', width: 16 },
          { header: 'Amount', key: 'amount', width: 14 }, { header: 'Share', key: 'share', width: 14 }, { header: 'Percent', key: 'percent', width: 10 }, { header: 'Earned', key: 'earned', width: 14 },
        ],
        rows: r.members.flatMap((m) => m.payments.map((p) => ({ teacher: m.name, ...p }))),
      },
    ]);
  });
}
