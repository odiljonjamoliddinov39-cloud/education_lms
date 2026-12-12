import { createCollection } from './collection.js';
import { getSetting, setSetting } from './settings.js';
import { students } from './entities.js';
import { listUsers } from './store.js';
import { todayIso } from './payments.js';
import * as S from './salesKpi.js';

// Operator (sales) side of the report: the leads an operator brings in, the trials an admin confirms,
// the first payments, and the monthly KPI worked out from them (rules in salesKpi.js).
//
// A lead is {id, source:'manual'|'api'|'bitrix24'|'amocrm', externalId, sellerId, name, phone, format, courseName, coursePrice,
//   stage, stageHistory[], createdAt:'YYYY-MM-DD', trialDate, attended, attendedBy, registeredAt, firstPayment}.
// The first payment and the registration also come from Students & Payments by phone number, so nobody types them twice.

export const leads = createCollection('leads');
const cashTx = createCollection('cashTransactions');
const KEY = 'salesV1';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);

export const SELLER_CAT = 'Operator';

export function loadSales() {
  const s = getSetting(KEY);
  return { trialAdmins: { online: null, offline: null }, reportViewers: null, ...(s && typeof s === 'object' ? s : {}) };
}
export const saveSales = (v) => setSetting(KEY, v);

export const isSellerKpi = (kpi) => kpi?.mode === 'sales';
export const validDate = (d) => typeof d === 'string' && ISO_DATE.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
export const leadDay = (iso) => tashkentDay(iso);

// ---- leads with what Students & Payments already knows
// A student with the same phone (the representative's) who paid for lessons is the lead's first payment; joining a group is the registration.
export function effectiveLeads() {
  const all = leads.list().map((l) => ({ ...l, createdIso: l.createdAt, createdAt: l.day || tashkentDay(l.createdAt) })); // createdAt as the Tashkent day
  const byPhone = new Map();
  for (const st of students.list()) {
    const key = S.normalizePhone(st.parentPhone);
    if (key.length < 9) continue;
    if (!byPhone.has(key)) byPhone.set(key, []);
    byPhone.get(key).push(st);
  }
  if (!byPhone.size) return all;
  const pay = cashTx.list().filter((t) => !t.voidedAt && (t.currency || 'UZS') === 'UZS' && t.amount > 0 && t.lessons > 0);
  return all.map((l) => {
    const sts = byPhone.get(S.normalizePhone(l.phone));
    if (!sts || l.stage === 'JUNK') return l;
    const ids = new Set(sts.map((s) => s.id));
    const first = pay.filter((t) => ids.has(t.studentId)).map((t) => ({ amount: t.amount, date: t.createdDate || tashkentDay(t.createdAt) })).sort((a, b) => a.date.localeCompare(b.date))[0];
    const out = { ...l };
    if (!out.firstPayment && first && first.date >= l.createdAt) { out.firstPayment = { amount: first.amount, date: first.date, by: 'lms', auto: true }; out.autoPaid = true; }
    if (!out.registeredAt) {
      const joined = sts.filter((s) => !s.isTrial && s.createdAt).map((s) => tashkentDay(s.createdAt)).sort()[0];
      if (joined && joined >= l.createdAt) { out.registeredAt = joined; out.autoRegistered = true; }
    }
    return out;
  });
}

// ---- one operator, one month
// The admins who confirm the trials: one for online, one for offline (the manager picks; else the first administrator).
export function trialAdminIds(sales = loadSales()) {
  const users = listUsers().filter((u) => u.active !== false);
  const valid = new Set(users.map((u) => u.id));
  const first = users.find((u) => u.role === 'administrator')?.id || null;
  const offline = valid.has(sales.trialAdmins?.offline) ? sales.trialAdmins.offline : first;
  const online = valid.has(sales.trialAdmins?.online) ? sales.trialAdmins.online : offline;
  return { online, offline };
}
export function sellerReport(kpi, sellerId, month, list = effectiveLeads()) {
  return S.sellerMonth({ leads: list, sellerId, month, config: kpi, today: todayIso(), admins: trialAdminIds() });
}
const firstRuleMonth = (kpi) => ((kpi?.salesHistory || []).map((v) => v.from).sort()[0]) || '';

// What the operator earned in a period: the fixed part by the days worked, the trial and stay money by the dates they happened on.
export function sellerEarnings(kpi, sellerId, period, workShare = (m) => m.share ?? 1) {
  const list = effectiveLeads();
  const byId = new Map(list.map((l) => [l.id, l]));
  const first = firstRuleMonth(kpi);
  let amount = 0; let fixed = 0; let incomplete = false; const lines = [];
  for (const m of period.months) {
    const r = sellerReport(kpi, sellerId, m.month, list);
    if (r.ruleMissing) { if (!first || m.month >= first) incomplete = true; continue; }
    fixed += r.fixed * workShare(m);
    const saleDate = (l) => (r.saleBasis === 'registration' ? l?.registeredAt : l?.firstPayment?.date) || '';
    for (const x of r.trialLines) { const l = byId.get(x.id); if (period.has(l?.trialDate || '')) { amount += x.amount; lines.push({ kind: 'trial', date: l.trialDate, student: l.name, earned: Math.round(x.amount) }); } }
    for (const x of r.saleLines) { const l = byId.get(x.id); if (period.has(saleDate(l))) { amount += x.amount; lines.push({ kind: 'sale', date: saleDate(l), student: l.name, earned: Math.round(x.amount) }); } }
  }
  return { fixed: Math.round(fixed), kpi: Math.round(amount), incomplete, lines };
}

// "Chek": the rate in force now and how many more it takes to reach the next one.
export function checkInfo(report) {
  if (!report?.rule) return null;
  const one = (raw, count) => {
    const p = raw && S.normalizePart(raw);
    if (!p) return null;
    if (p.mode === 'conversion') return null; // the steps are conversion percents, not counts: the gauge shows them (to whoever may see conversion)
    if (p.mode === 'fixed') return p.value ? { rate: { unit: p.unit, value: p.value }, next: null } : null;
    const cur = p.tiers.filter((t) => (p.apply === 'all' ? count : count + 1) > t.from).pop() || p.tiers[0];
    const next = p.tiers.find((t) => t.from > cur.from);
    return { rate: { unit: cur.unit, value: cur.value }, next: next ? { rate: { unit: next.unit, value: next.value }, left: next.from + 1 - count } : null };
  };
  return { trial: one(report.rule.trial, report.attended), sale: one(report.rule.sale, report.stayedCount) };
}

// Trials an operator sent on their way today (phone counted once).
export function onWayToday(sellerId, list = effectiveLeads()) {
  const today = todayIso(); const seen = new Set(); let n = 0;
  for (const l of list) {
    if (l.sellerId !== sellerId || l.stage === 'JUNK') continue;
    const setToday = (l.stageHistory || []).some((h) => h.stage === 'TRIAL_SET' && String(h.at).slice(0, 10) === today) || (l.createdAt === today && l.trialDate && S.STAGE_INDEX[l.stage] >= S.STAGE_INDEX.TRIAL_SET);
    if (!setToday) continue;
    const k = S.normalizePhone(l.phone); if (seen.has(k)) continue; seen.add(k); n += 1;
  }
  return n;
}

// The whole card of an operator for a month (names instead of lead ids), for the report pages.
export function sellerCard(kpi, sellerId, month, { withConversion = false } = {}) {
  const list = effectiveLeads();
  const byId = new Map(list.map((l) => [l.id, l]));
  const r = sellerReport(kpi, sellerId, month, list);
  const goal = kpi?.dailyGoal || { enabled: false };
  const convParts = ['trial', 'sale'].map((k) => {
    const p = r.rule && S.normalizePart(r.rule[k]);
    if (!p || p.mode !== 'conversion') return null;
    const value = p.metric === 'trial' ? r.convTrial : r.convQualified;
    let index = 0; p.tiers.forEach((t, i) => { if (value >= t.from) index = i; });
    return { part: k, metric: p.metric, value, index, tiers: p.tiers.map((t) => ({ from: t.from, unit: t.unit, value: t.value })) };
  }).filter(Boolean);
  const todaySale = r.stayedLeads.filter((l) => (r.saleBasis === 'registration' ? l.registeredAt : l.firstPayment?.date) === todayIso()).length;
  const named = (lines) => lines.map((x) => ({ date: byId.get(x.id)?.trialDate || '', student: byId.get(x.id)?.name || '', base: x.base, rate: { unit: x.rate.unit, value: x.rate.value }, amount: Math.round(x.amount) }));
  return {
    month, ruleMissing: r.ruleMissing, rule: r.rule, description: r.rule ? S.describeRule(r.rule, (n) => `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} UZS`) : '',
    leadsGiven: r.leadsGiven, trialsSet: r.trialsSet, attended: r.attended, stayedCount: r.stayedCount, saleBasis: r.saleBasis,
    paidCount: r.paidCount, firstPaymentsSum: r.firstPaymentsSum, trialPay: r.trialPay, saleBonus: r.saleBonus, fixed: r.fixed, total: r.total,
    conversions: withConversion ? r.conversions : null,
    role: r.role, hasConversion: convParts.length > 0,
    // For an admin's card: which trials they are responsible for (set under Team and roles); with neither, no trial counts for them.
    trialAdmin: r.role === 'admin' ? { online: trialAdminIds().online === sellerId, offline: trialAdminIds().offline === sellerId } : null,
    // The Conversion card is the page of an operator or admin: also while the rates are not entered yet (then it asks for them).
    layout: convParts.length > 0 || r.ruleMissing || r.role === 'admin' ? 'conversion' : 'classic',
    // The conversion basis of the pay (leads, qualified, sales, percents) and the tier table it is read from: shown to those who may see conversion.
    conv: withConversion ? { leads: r.leadsAll, qualified: r.qualifiedCount, sales: r.stayedCount, attended: r.attended, qualifiedPct: r.convQualified, trialPct: r.convTrial, overallPct: r.convOverall, parts: convParts } : null,
    missed: r.missedLeads.map((l) => ({ date: l.trialDate || '', student: l.name || '' })),
    trialLines: named(r.trialLines), saleLines: named(r.saleLines),
    chek: checkInfo(r), daysLeft: r.daysLeft, next: r.next,
    today: { onWay: onWayToday(sellerId), sales: todaySale, goal: { enabled: Boolean(goal.enabled), trial: goal.trial ?? null, sale: goal.sale ?? null } },
  };
}

// Who may see which lead.
export function seesLead(lead, { manager, sellerId, adminOnline, adminOffline }) {
  return manager || sellerId === lead.sellerId || (adminOnline && lead.format === 'online') || (adminOffline && lead.format === 'offline');
}

// Who sees an operator's conversion numbers: the administrators and the people with the general report, until the manager picks.
export function conversionViewerIds(accessList, sales = loadSales()) {
  const active = listUsers().filter((u) => u.active !== false);
  const valid = new Set(active.map((u) => u.id));
  if (Array.isArray(sales.reportViewers)) return sales.reportViewers.filter((id) => valid.has(id));
  return [...new Set([...active.filter((u) => u.role === 'administrator').map((u) => u.id), ...accessList])];
}
