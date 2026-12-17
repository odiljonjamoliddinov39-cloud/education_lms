import { randomUUID } from 'node:crypto';
import { createCollection } from './collection.js';
import { requireAuth } from './auth.js';
import { hasPermission, getRole } from './roles.js';
import { getSetting, setSetting, clearSetting } from './settings.js';
import { listUsers, findById } from './store.js';
import { groups, students, lessons, inactiveGroupIds, isOnBreak, presentOf } from './entities.js';
import { LEVELS } from './levels.js';
import { lessonDays, lessonsPerPayment } from './payments.js';
import { heldAssistantSessions, declinedOn } from './assistants.js';
import { sellerEarnings, sellerCard, SELLER_CAT, conversionViewerIds, loadSales, trialAdminIds } from './sales.js';
import * as K from './lessonKpi.js';
import { sendXlsx } from './exportXlsx.js';

// Finance: the general report ("Umumiy hisobot"), each person's own report, and the cash book.
//
// Money in comes from Students & Payments (cash entries). Lessons taught come from the
// attendance teachers mark. Salaries are worked out from the KPI settings kept here (lesson
// based with a loyalty bonus, a percent of payments, per student added, or fixed only).
// Expenses, salary payments, withdrawals and cash moves are entered here, in the cash book.
//
// Everything is in UZS. A student's payment in another currency is not counted.

const cashTx = createCollection('cashTransactions');
const tariffs = createCollection('tariffs');
const bookTx = createCollection('financeTx');

const KEY = 'financeV2';
export const ACCOUNTS = ['cash', 'card', 'terminal'];
export const TX_TYPES = ['salary', 'expense', 'cashin', 'withdraw', 'transfer', 'category'];
export const MODES = ['lesson', 'creation', 'sales', 'none']; // "percent of payments" was folded into the lesson KPI
const MAX_MONEY = 10_000_000_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const clean = (v, max = 80) => String(v ?? '').trim().slice(0, max);
const norm = (s) => String(s || '').trim().toLowerCase();
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);
export const todayIso = () => tashkentDay(new Date().toISOString());
const validDate = (d) => typeof d === 'string' && ISO_DATE.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const monthEnd = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}`; };
const daysInMonth = (m) => Number(monthEnd(m).slice(8));
const prevMonth = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm - 2, 1)).toISOString().slice(0, 7); };
const nextMonth = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 7); };
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const lessonDate = (l) => l.date || (l.createdAt ? tashkentDay(l.createdAt) : '');
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const cashDate = (t) => t.createdDate || (t.createdAt ? tashkentDay(t.createdAt) : '');
const sum = (list, f = (x) => x) => list.reduce((n, x) => n + f(x), 0);

// ============================================================ settings
const DEFAULTS = () => ({
  cats: ['Ustozlar', 'Menejer', 'Administratsiya', 'Operator'],
  expenseCats: ['Ijara', 'Kommunal', 'Soliq'],
  rentMoved: true, // the rent used to be a salary category; on older data it is moved to the expenses once (see migrate)
  assignments: {}, // userId -> category name; the keys are the people in the report
  kpi: {}, // userId -> { mode, fixed, fixedActive, perStudent, rules, loyaltyEnabled }
  starts: {}, ends: {}, // userId -> first / last day of work
  recurring: { Ijara: { amount: 1000, unit: 'USD', rate: 12000 } }, // category or expense -> what is paid every month
  cashOpening: null, // { date, balances: { cash, card, terminal } }
  reportAccess: null, // who sees the general report: null until first saved (then the finance-permission roles and the manager), after that exactly this list
  closed: {}, // month -> the month's figures kept when it was closed
  startMonth: '', // first month of bookkeeping: the profit left over is added up from here
});

// The old Finance section (monthly KPI report) is gone. Its data is kept aside once, never read again.
function retireLegacy() {
  const old = getSetting('financeSettings');
  if (old !== undefined) {
    if (getSetting('financeSettingsLegacy') === undefined) setSetting('financeSettingsLegacy', old);
    clearSetting('financeSettings');
  }
}
retireLegacy();

// Who sees the general report. Until someone saves the list it is the people whose role has the Finance
// permission plus the manager (Hamidov Mirabzal); after that it is exactly the saved list, at least one person.
export function accessIds(cfg = loadConfig()) {
  const active = listUsers().filter((u) => u.active !== false);
  const valid = new Set(active.map((u) => u.id));
  const initial = () => active.filter((u) => hasPermission(u.role, 'finance') || /\bmirabzal\b/i.test(u.name)).map((u) => u.id);
  if (Array.isArray(cfg.reportAccess)) {
    const ids = cfg.reportAccess.filter((id) => valid.has(id));
    if (ids.length) return ids;
  }
  return initial();
}

export function loadConfig() {
  const s = getSetting(KEY);
  const cfg = { ...DEFAULTS(), ...(s && typeof s === 'object' ? s : {}) };
  // The Operator category (people paid for leads and trials) is always there, right after the administration.
  if (!cfg.cats.includes(SELLER_CAT)) {
    const at = cfg.cats.indexOf('Administratsiya');
    cfg.cats = [...cfg.cats]; cfg.cats.splice(at >= 0 ? at + 1 : cfg.cats.length, 0, SELLER_CAT);
  }
  return cfg;
}
export const saveConfig = (c) => setSetting(KEY, c);

// Older saved data: the rent (a salary category with a monthly amount and nobody in it) becomes an expense with the same monthly
// amount ("we usually pay"), its payments become expenses; "percent of payments" KPIs become lesson KPIs with the same rules.
export function migrateFinance() {
  const s = getSetting(KEY);
  if (!s || typeof s !== 'object') return;
  const cfg = { ...DEFAULTS(), ...s };
  let changed = false;
  if (!s.rentMoved) {
    for (const cat of [...cfg.cats]) {
      if (/^(arenda|ijara)$/i.test(cat.trim()) && !Object.values(cfg.assignments).includes(cat)) {
        cfg.cats = cfg.cats.filter((c) => c !== cat);
        if (!cfg.expenseCats.includes(cat)) cfg.expenseCats = [cat, ...cfg.expenseCats];
        for (const t of bookTx.list()) if (t.type === 'category' && t.category === cat) bookTx.update(t.id, { type: 'expense' });
      }
    }
    cfg.rentMoved = true; changed = true;
  }
  for (const k of Object.values(cfg.kpi || {})) if (k?.mode === 'payment') { k.mode = 'lesson'; k.loyaltyEnabled = Boolean(k.loyaltyEnabled); changed = true; }
  if (changed) saveConfig(cfg);
}
migrateFinance();

// ============================================================ periods
// A period is from..to (inclusive days). `months` lists every calendar month it touches with the
// share of that month's days that fall inside it (1 for a whole month).
export function makePeriod(from, to) {
  const today = todayIso();
  if (!validDate(from)) from = `${today.slice(0, 7)}-01`;
  if (!validDate(to)) to = monthEnd(from.slice(0, 7));
  if (to < from) [from, to] = [to, from];
  const months = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && months.length < 60; m = nextMonth(m)) {
    const a = from > `${m}-01` ? from : `${m}-01`;
    const b = to < monthEnd(m) ? to : monthEnd(m);
    months.push({ month: m, share: (Date.parse(b) - Date.parse(a)) / 86400000 / daysInMonth(m) + 1 / daysInMonth(m), whole: a === `${m}-01` && b === monthEnd(m) });
  }
  const wholeMonth = months.length === 1 && months[0].whole;
  return { from, to, months, wholeMonth, month: wholeMonth ? months[0].month : '', interim: to >= today, asOf: to > today ? today : to, has: (d) => d >= from && d <= to };
}
const monthPeriod = (m) => makePeriod(`${m}-01`, monthEnd(m));

// The share of each month of the period that falls inside the person's working days.
function workShares(period, start, end) {
  let total = 0;
  for (const { month } of period.months) {
    const a = [period.from, `${month}-01`, start || ''].sort().pop();
    const b = [period.to, monthEnd(month), end || '9999-12-31'].sort()[0];
    if (b >= a) total += ((Date.parse(b) - Date.parse(a)) / 86400000 + 1) / daysInMonth(month);
  }
  return total;
}

// The people paid as a group's MAIN teachers. The group's support teacher (set with the Yordamchi button) is paid by the
// support rules instead, so they are never also paid as the main teacher of the same group.
// Teachers marked "support" in the group's Teachers list are paid by the support rules, on every lesson the group holds.
export const supportTeachersOf = (g) => (g?.teacherIds || []).filter((id) => (g?.supportTeacherIds || []).includes(id) && id !== g?.assistant?.staffId);
export const mainTeachersOf = (g) => (g?.teacherIds || []).filter((id) => id !== g?.assistant?.staffId && !(g?.supportTeacherIds || []).includes(id));

// ============================================================ data from the rest of the system
// The cashes a student payment went into: its split parts, or the whole amount into one cash.
export const incomeParts = (t) => (Array.isArray(t.parts) && t.parts.length ? t.parts.filter((x) => ACCOUNTS.includes(x.account)) : [{ account: t.account, amount: t.amount }]);
export function methodAccount(method) {
  if (method === 'transfer') return 'card';
  if (method === 'card') return 'terminal';
  return 'cash';
}
// Everything the report needs, read once per request.
export function readData() {
  const off = inactiveGroupIds();
  const groupList = groups.list();
  const gById = new Map(groupList.map((g) => [g.id, g]));
  const tById = new Map(tariffs.list().map((t) => [t.id, t]));
  const studentList = students.list();
  const sById = new Map(studentList.map((s) => [s.id, s]));
  const income = cashTx.list()
    .filter((t) => !t.voidedAt && (t.currency || 'UZS') === 'UZS' && !off.has(t.groupId))
    .map((t) => ({ ...t, date: cashDate(t), account: ACCOUNTS.includes(t.account) ? t.account : methodAccount(t.method) }));

  // days on which a group's attendance was marked = lessons taught
  const heldMap = new Map();
  for (const l of lessons.list()) {
    if (l.baseOnly || !l.attendance || !Object.keys(l.attendance).length) continue;
    const g = gById.get(l.groupId);
    const date = lessonDate(l);
    if (!g || off.has(g.id) || !date) continue;
    const key = `${g.id}@${date}`;
    if (!heldMap.has(key)) heldMap.set(key, { id: key, groupId: g.id, date, status: 'held', teacherIds: mainTeachersOf(g), present: Object.entries(l.attendance).filter(([, v]) => presentOf(v) === true).map(([id]) => id) });
  }
  // Support pay: the group's Yordamchi (set on the group card) is paid by the support rates on every lesson the group holds,
  // from the day they started, with no separate marking. (A group saved earlier with a teacher ticked as "support" in its
  // Teachers list is paid the same way.) Each held lesson is one support session; who came is taken from the attendance.
  const supportSessions = [];
  for (const h of heldMap.values()) {
    const g = gById.get(h.groupId);
    const ids = new Set(supportTeachersOf(g));
    const a = g?.assistant;
    if (a?.staffId && (!validDate(a.since) || h.date >= a.since)) ids.add(a.staffId);
    for (const uid of ids) supportSessions.push({ id: `T${h.id}#${uid}`, groupId: h.groupId, date: h.date, assistantId: uid, status: 'held', present: h.present || [] });
  }
  const ledgerStudents = [];
  const packages = [];
  for (const s of studentList) {
    const g = gById.get(s.groupId);
    if (!g || off.has(g.id) || s.isTrial) continue; // a probniy student's lessons are free; their money is "trial income"
    const t = tById.get(g.tariffId);
    const joined = s.createdAt ? tashkentDay(s.createdAt) : '2000-01-01';
    const pauses = [...(s.pauses || [])];
    if (isOnBreak(s) && s.breakSince) pauses.push({ from: s.breakSince, to: null });
    const tc = s.trialCredit;
    ledgerStudents.push({
      id: s.id, name: s.name, level: g.level || '', tariff: g.tariffId || '', tariffPrice: t && (t.currency || 'UZS') === 'UZS' ? t.price : 0, packageLessons: t ? lessonsPerPayment(t) : 12,
      memberships: [{ groupId: g.id, from: joined, to: s.status === 'archived' ? (s.archivedAt || todayIso()) : null }], assistantDeclines: s.assistantDeclines || [],
      trialUntil: tc?.at ? addDays(tc.at, -1) : null, pauses,
    });
    if (tc?.amount > 0 && tc.lessons > 0) {
      packages.push({ id: `${s.id}#trial`, studentId: s.id, paidAt: tc.at, lessons: tc.lessons, listPrice: 0, paidAmount: tc.amount });
    }
  }
  for (const t of income) {
    const s = sById.get(t.studentId);
    if (!s || s.isTrial || t.trialCreditedAt || !(t.lessons > 0)) continue;
    packages.push({ id: t.id, studentId: s.id, paidAt: t.date, lessons: t.lessons, listPrice: 0, paidAmount: t.amount });
  }
  const trialIncome = income.filter((t) => sById.get(t.studentId)?.isTrial);
  return {
    off, gById, tById, sById, groupList, studentList, income, trialIncome,
    lessons: [...heldMap.values()], ledgerStudents, packages, assistantSessions: heldAssistantSessions(), supportSessions,
    users: new Map(listUsers().map((u) => [u.id, u])),
  };
}
const ledgerAt = (data, asOf) => K.buildLedger({ students: data.ledgerStudents, lessons: data.lessons, packages: data.packages, asOf });

// ============================================================ the cash book
const liveTx = () => bookTx.list().filter((t) => !t.cancelledAt);
function salaryMonthOf(t) { return t.salaryMonth || t.date.slice(0, 7); }
// A salary payment belongs to the month it is for; it counts in a period that covers that month
// (or, for a part of a month, when it was paid inside the period).
function salaryInPeriod(t, period) {
  if (t.type !== 'salary' || t.date > todayIso()) return false;
  if (!t.salaryMonth) return period.has(t.date);
  const m = period.months.find((x) => x.month === t.salaryMonth);
  return Boolean(m && (m.whole || period.has(t.date)));
}

export function cashBalances(data, cfg = loadConfig()) {
  const op = cfg.cashOpening;
  const today = todayIso();
  const known = Boolean(op?.date && op.date <= today && ACCOUNTS.every((a) => Number.isSafeInteger(op.balances?.[a])));
  const balances = Object.fromEntries(ACCOUNTS.map((a) => [a, known ? op.balances[a] : 0]));
  const counts = (date) => date <= today && !(known && date < op.date);
  for (const t of data.income) if (counts(t.date)) for (const x of incomeParts(t)) balances[x.account] += x.amount;
  for (const t of liveTx()) {
    if (!counts(t.date) || !ACCOUNTS.includes(t.from)) continue;
    if (t.type === 'transfer' && ACCOUNTS.includes(t.to)) { balances[t.from] -= t.amount; balances[t.to] += t.amount; }
    else if (t.type === 'cashin') balances[t.from] += t.amount;
    else if (['salary', 'expense', 'withdraw', 'category'].includes(t.type)) balances[t.from] -= t.amount;
  }
  return { known, balances, total: sum(ACCOUNTS, (a) => balances[a]) };
}

// ============================================================ salaries
const isRentCat = (cfg, cat) => !Object.values(cfg.assignments).includes(cat) && Boolean(cfg.recurring[cat]?.amount);
function recurringPlanned(cfg, cat, period) {
  const r = cfg.recurring[cat];
  if (!r?.amount) return 0;
  return Math.round(sum(period.months, (m) => Math.round(r.amount * (r.unit === 'USD' ? r.rate || 0 : 1) * m.share)));
}

// A person's pay: the main KPI plus, when switched on, the assistant sessions (paid from the centre, the teacher's KPI is not reduced).
function memberEarnings(cfg, data, ledger, userId, period) {
  const base = mainEarnings(cfg, data, ledger, userId, period);
  const kpi = cfg.kpi[userId];
  if (base.kept || base.missing || !kpi?.assistantEnabled) return base;
  const r = K.assistantReport({ ledger, sessions: data.supportSessions, assistantId: userId, config: { assistantMode: kpi.assistantMode, assistantRules: toRules(kpi.assistantRules), assistantLoyalty: kpi.assistantLoyalty }, inPeriod: period.has });
  const assistant = {
    total: r.total, sessionsHeld: r.sessionsHeld, mode: r.mode, pending: r.pending,
    rows: r.rows.map((x) => ({ id: x.student.id, name: x.student.name, groupId: data.sById.get(x.student.id)?.groupId || '', group: data.gById.get(data.sById.get(x.student.id)?.groupId)?.name || '', sessions: x.sessions, percent: x.basePercent, bonusPercent: x.bonusPercent, fixedPerPackage: x.fixedPerPackage, amount: x.amount, ruleMissing: x.ruleMissing })),
  };
  return { ...base, assistant, earned: base.earned + r.total, incomplete: base.incomplete || r.pending };
}
function mainEarnings(cfg, data, ledger, userId, period) {
  const kept = period.wholeMonth ? cfg.closed?.[period.month]?.members?.[userId] : null;
  if (kept) return { ...kept, missing: false, kept: true };
  const kpi = cfg.kpi[userId];
  if (!kpi) return { fixed: 0, kpi: 0, earned: 0, incomplete: true, missing: true, mode: 'none', rows: [], lessonsHeld: 0 };
  const fixed = kpi.fixedActive ? Math.round((Number(kpi.fixed) || 0) * workShares(period, cfg.starts[userId], cfg.ends[userId])) : 0;
  let amount = 0; let incomplete = false; let rows = []; let lessonsHeld = 0; let lines = [];
  if (kpi.mode === 'lesson') {
    const r = K.teacherReport({ ledger, teacherId: userId, config: { rules: toRules(kpi.rules), loyaltyEnabled: kpi.loyaltyEnabled }, inPeriod: period.has });
    amount = r.total; incomplete = r.pending; rows = r.rows.map((x) => ({ ...x, groupId: x.student.groupId, group: data.gById.get(x.student.groupId)?.name || '' })); lessonsHeld = r.lessonsHeld;
  } else if (kpi.mode === 'sales') {
    const first = (kpi.salesHistory || []).map((v) => v.from).sort()[0] || '';
    // before the operator's first rule: what they were paid by before (e.g. as a teacher), else nothing yet
    if (first && period.to < `${first}-01`) {
      if (kpi.prev && kpi.prev.mode !== 'sales') return mainEarnings({ ...cfg, kpi: { ...cfg.kpi, [userId]: { ...kpi, ...kpi.prev, prev: null } } }, data, ledger, userId, period);
      return { fixed: 0, kpi: 0, earned: 0, incomplete: false, missing: false, mode: 'sales', rows: [], lessonsHeld: 0 };
    }
    const r = sellerEarnings(kpi, userId, period, (m) => workShares({ from: period.from, to: period.to, months: [m] }, cfg.starts[userId], cfg.ends[userId]));
    return { fixed: r.fixed, kpi: r.kpi, earned: r.fixed + r.kpi, incomplete: r.incomplete, missing: false, mode: 'sales', rows: [], lessonsHeld: 0, lines: r.lines };
  } else if (kpi.mode === 'creation') {
    const made = data.studentList.filter((s) => s.createdBy === userId && s.createdAt && period.has(tashkentDay(s.createdAt)));
    for (const st of made) {
      let earned = Number(kpi.perStudent) || 0;
      if (kpi.creationUnit === 'percent') {
        // a percent of what the student really paid in the period
        const paid = sum(data.income.filter((t) => t.studentId === st.id && period.has(t.date)), (t) => t.amount);
        earned = Math.round((paid * (Number(kpi.creationPercent) || 0)) / 100);
      }
      amount += earned;
      lines.push({ date: tashkentDay(st.createdAt), student: st.name, earned });
    }
  }
  amount = Math.round(amount);
  return { fixed, kpi: amount, earned: fixed + amount, incomplete, missing: false, mode: kpi.mode, rows, lessonsHeld, lines };
}
const toRules = (rules) => (rules || []).map((r) => ({ unit: r.unit === 'amount' ? 'amount' : 'percent', percent: Number(r.percent) || 0, amount: Number(r.amount) || 0, tariffs: r.tariffs || r.tariffIds || [], levels: r.levels || [] }));

// ============================================================ one period's figures
function expectedRevenue(data, period) {
  let expected = 0; let discounts = 0;
  for (const m of period.months) {
    for (const s of data.studentList) {
      const g = data.gById.get(s.groupId);
      if (!g || data.off.has(g.id) || s.status === 'archived' || isOnBreak(s)) continue;
      if (s.createdAt && tashkentDay(s.createdAt).slice(0, 7) > m.month) continue;
      const t = data.tById.get(g.tariffId);
      if (!t || (t.currency || 'UZS') !== 'UZS') continue;
      const price = s.isTrial ? (Number.isSafeInteger(t.trialPrice) ? t.trialPrice : 0) : t.price;
      // A student who joined in the middle of the month pays for the lessons left: price × lessons left / lessons in the month.
      let part = m.share;
      const joined = s.createdAt ? tashkentDay(s.createdAt) : '';
      if (joined && joined.slice(0, 7) === m.month) {
        const days = lessonDays(g, m.month).days;
        if (days.length) part *= days.filter((d) => d >= joined).length / days.length;
      }
      expected += Math.round(price * part);
      discounts += Math.round(Math.min(Math.max(0, Number(s.discount) || 0), price) * part);
    }
  }
  return { expected, discounts };
}

export function periodFigures(cfg, data, period) {
  const ledger = ledgerAt(data, period.asOf);
  // A closed month keeps the revenue it had when it was closed: a payment that arrives later counts in the month it arrives.
  const keptMonth = period.wholeMonth ? cfg.closed?.[period.month] : null;
  const earned = keptMonth ? keptMonth.earned : K.earnedRevenue(ledger, period.has);
  const trialIncome = keptMonth ? keptMonth.trialIncome : sum(data.trialIncome.filter((t) => period.has(t.date)), (t) => t.amount);
  const members = Object.keys(cfg.assignments);
  const earnings = new Map();
  let salary = 0; let incomplete = false;
  for (const id of members) {
    const e = memberEarnings(cfg, data, ledger, id, period);
    earnings.set(id, e); salary += e.earned; incomplete = incomplete || e.incomplete;
  }
  const tx = liveTx().filter((t) => period.has(t.date));
  const rentCats = cfg.cats.filter((c) => isRentCat(cfg, c));
  let rentPlanned = 0; let rentPaid = 0;
  const rentRows = {};
  for (const cat of rentCats) {
    const paid = sum(tx.filter((t) => (t.type === 'category' || t.type === 'expense') && t.category === cat), (t) => t.amount);
    const planned = Math.max(recurringPlanned(cfg, cat, period), paid);
    rentRows[cat] = { planned, paid }; rentPlanned += planned; rentPaid += paid;
  }
  // An expense we usually pay every month counts as the planned amount until it is paid (what is still due is part of the expenses).
  const expenseRows = {};
  let expenseDue = 0;
  for (const name of cfg.expenseCats) {
    const paid = sum(tx.filter((t) => t.type === 'expense' && t.category === name), (t) => t.amount);
    const planned = recurringPlanned(cfg, name, period);
    const due = Math.max(0, planned - paid);
    expenseRows[name] = { paid, planned, due }; expenseDue += due;
  }
  const otherExpenses = sum(tx.filter((t) => t.type === 'expense' && !rentCats.includes(t.category)), (t) => t.amount);
  const withdraw = sum(tx.filter((t) => t.type === 'withdraw' && t.date <= todayIso()), (t) => t.amount);
  const revenue = earned.amount + trialIncome;
  const expenses = otherExpenses + expenseDue + rentPlanned;
  return { ledger, earned, trialIncome, revenue, salary, incomplete, earnings, otherExpenses, expenseRows, expenseDue, rentRows, rentPlanned, rentPaid, expenses, withdraw, profit: incomplete ? null : revenue - salary - expenses };
}

export function defaultStartMonth(cfg, data) {
  if (cfg.startMonth && ISO_MONTH.test(cfg.startMonth)) return cfg.startMonth;
  const months = [todayIso().slice(0, 7), ...data.income.map((t) => t.date.slice(0, 7)), ...bookTx.list().map((t) => t.date.slice(0, 7))].filter(Boolean);
  return months.sort()[0];
}
// Profit left over from the months before `untilMonth` (their profit minus what was withdrawn).
export function carryOver(cfg, data, untilMonth) {
  let total = 0;
  for (let m = defaultStartMonth(cfg, data); m < untilMonth; m = nextMonth(m)) {
    const f = periodFigures(cfg, data, monthPeriod(m));
    if (f.profit === null) return null;
    total += f.profit - f.withdraw;
  }
  return total;
}

// ============================================================ closing a month
// Closing keeps the month's earned revenue and every person's salary as they are now. Money that arrives later
// does not change a closed month; it counts in the month it arrives. Reopening recalculates the month.
export function closeMonth(month, by, cfg = loadConfig()) {
  const today = todayIso();
  if (!ISO_MONTH.test(month)) return { error: 'The month must look like 2026-11' };
  if (monthEnd(month) >= today) return { error: 'A month can be closed only after it has ended' };
  const live = { ...cfg, closed: {} };
  const data = readData();
  const period = monthPeriod(month);
  const f = periodFigures(live, data, period);
  if (f.incomplete) return { error: 'The salary calculation of this month is incomplete: set the missing KPI rules first' };
  const members = {};
  for (const [id, e] of f.earnings) members[id] = { fixed: e.fixed, kpi: e.kpi, earned: e.earned, incomplete: false, mode: e.mode, lessonsHeld: e.lessonsHeld, rows: e.rows, lines: e.lines || [] };
  cfg.closed = { ...(cfg.closed || {}), [month]: { at: new Date().toISOString(), by, earned: f.earned, trialIncome: f.trialIncome, members } };
  saveConfig(cfg);
  return { closed: { at: cfg.closed[month].at, by } };
}

// Money received from students, day by day, for every day of the period up to today (days without a payment show 0).
export function dailyIncome(data, period) {
  const last = period.to > todayIso() ? todayIso() : period.to;
  const rows = new Map();
  for (let d = period.from, n = 0; d <= last && n < 800; d = addDays(d, 1), n += 1) rows.set(d, { date: d, total: 0, cash: 0, card: 0, terminal: 0, count: 0 });
  for (const t of data.income) {
    const row = rows.get(t.date);
    if (!row) continue;
    row.total += t.amount; for (const x of incomeParts(t)) row[x.account] += x.amount; row.count += 1;
  }
  return [...rows.values()];
}

// ============================================================ the report
export function buildReport(period, cfg = loadConfig()) {
  const data = readData();
  const f = periodFigures(cfg, data, period);
  const { expected, discounts } = expectedRevenue(data, period);
  const collectedRows = data.income.filter((t) => period.has(t.date));
  const collected = sum(collectedRows, (t) => t.amount);
  const byAccount = Object.fromEntries(ACCOUNTS.map((a) => [a, sum(collectedRows.flatMap(incomeParts).filter((x) => x.account === a), (x) => x.amount)]));
  const cash = cashBalances(data, cfg);
  const un = K.unearned(f.ledger);
  const tx = liveTx().filter((t) => period.has(t.date));

  const memo = new Map();
  const catRows = cfg.cats.map((name) => {
    const rent = isRentCat(cfg, name);
    const members = Object.entries(cfg.assignments).filter(([, c]) => c === name).map(([userId]) => {
      const e = f.earnings.get(userId);
      const u = data.users.get(userId);
      const given = sum(liveTx().filter((t) => t.staffId === userId && salaryInPeriod(t, period)), (t) => t.amount);
      const carry = period.wholeMonth ? salaryCarryInto(cfg, data, userId, period.month, memo) : 0;
      return { userId, name: u?.name || '—', email: u?.email || '', mode: e.mode, calculated: e.earned, given, carry, due: e.missing ? 0 : Math.max(0, e.earned - given - carry), incomplete: e.incomplete, missing: e.missing };
    });
    const given = rent ? f.rentRows[name].paid : sum(members, (m) => m.given) + sum(tx.filter((t) => t.type === 'category' && t.category === name), (t) => t.amount);
    const calculated = rent ? f.rentRows[name].planned : sum(members, (m) => m.calculated);
    const due = rent ? Math.max(0, calculated - given) : sum(members, (m) => m.due);
    return { name, rent, calculated, given, due, members, incomplete: members.some((m) => m.incomplete), recurring: cfg.recurring[name] || null };
  });
  const expenseRows = cfg.expenseCats.map((name) => ({ name, given: f.expenseRows[name].paid, due: f.expenseRows[name].due, monthly: cfg.recurring[name] ? Math.round(cfg.recurring[name].amount * (cfg.recurring[name].unit === 'USD' ? cfg.recurring[name].rate || 0 : 1)) : 0, recurring: cfg.recurring[name] || null }));

  const carry = period.wholeMonth ? carryOver(cfg, data, period.month) : 0;
  const left = f.profit === null || carry === null ? null : carry + f.profit - f.withdraw;
  const free = cash.known ? cash.total - un.amount : null;
  return {
    period: { from: period.from, to: period.to, interim: period.interim, wholeMonth: period.wholeMonth, month: period.month, asOf: period.asOf },
    revenue: { expected, collected, discounts, byAccount, daily: dailyIncome(data, period) },
    cash,
    salaries: { calculated: sum(catRows, (c) => c.calculated), given: sum(catRows, (c) => c.given), due: sum(catRows, (c) => c.due), cats: catRows },
    expenses: { given: sum(expenseRows, (e) => e.given), due: sum(expenseRows, (e) => e.due), items: expenseRows },
    result: {
      unearned: { lessons: un.lessons, amount: un.amount }, debt: { lessons: un.debtLessons, amount: un.debtAmount },
      earnedRevenue: f.earned.amount, trialIncome: f.trialIncome, lateLessons: f.earned.lateLessons, lateAmount: f.earned.lateAmount,
      salary: f.salary, expenses: f.expenses, profit: f.profit, incomplete: f.incomplete, withdraw: f.withdraw, carry, left,
    },
    withdrawLimit: left === null ? null : { left, free, limit: free === null ? left : Math.min(left, free) },
    config: { startMonth: defaultStartMonth(cfg, data), openingKnown: cash.known },
    closed: period.wholeMonth && cfg.closed?.[period.month] ? { at: cfg.closed[period.month].at, by: cfg.closed[period.month].by } : null,
    canClose: period.wholeMonth && monthEnd(period.month) < todayIso(),
  };
}

// ---- salary paid ahead: money given over what a month earned is taken off the next month's salary, and carries on if still more.
const salaryPaidFor = (userId, month) => sum(liveTx().filter((t) => t.type === 'salary' && t.staffId === userId && t.date <= todayIso() && salaryMonthOf(t) === month), (t) => t.amount);
const firstSalaryMonth = (userId) => liveTx().filter((t) => t.type === 'salary' && t.staffId === userId).map(salaryMonthOf).sort()[0] || null;
function salaryCarryInto(cfg, data, userId, month, memo = new Map()) {
  const first = firstSalaryMonth(userId);
  if (!first || month <= first) return 0;
  const key = `${userId}|${month}`;
  if (memo.has(key)) return memo.get(key);
  const prev = prevMonth(month);
  const got = salaryPaidFor(userId, prev) + salaryCarryInto(cfg, data, userId, prev, memo);
  let carry = 0;
  if (got) {
    const e = memberEarnings(cfg, data, ledgerAt(data, monthPeriod(prev).asOf), userId, monthPeriod(prev));
    if (!e.incomplete) carry = Math.max(0, Math.round(got - e.earned));
  }
  memo.set(key, carry);
  return carry;
}


// ============================================================ a teacher's plan for the month
// What the teacher is due to earn this month if every scheduled lesson is taught: the lessons already held plus the
// group calendar's days still to come (the same calendar, and the same lessons-per-plan cap, that billing uses), run
// through the very same package accounting as the real figures — so a student who pays in the middle of the month
// only brings the lessons their payment covers as "paid", the rest are "waiting for payment" (still earned when taught).
export function teacherMonthPlan(cfg, data, ledgerNow, userId, month, earnedNow) {
  const kpi = cfg.kpi[userId];
  if (!kpi || kpi.mode !== 'lesson') return null;
  const today = todayIso();
  const end = monthEnd(month);
  if (end < today) return null; // a month that is over has nothing left to plan
  const heldIds = new Set(data.lessons.map((l) => l.id));
  const projected = [];
  let unmarked = 0;
  for (const g of data.groupList) {
    if (data.off.has(g.id) || !mainTeachersOf(g).includes(userId)) continue;
    for (const day of lessonDays(g, month).days) {
      const id = `${g.id}@${day}`;
      if (heldIds.has(id)) continue;
      if (day < today) { unmarked++; continue; } // a past day nobody marked: not counted, shown as "not marked"
      projected.push({ id, groupId: g.id, date: day, status: 'held', teacherIds: mainTeachersOf(g) });
    }
  }
  const ledger = K.buildLedger({ students: data.ledgerStudents, lessons: [...data.lessons, ...projected], packages: data.packages, asOf: end });
  const inMonth = (d) => d.startsWith(month);
  const r = K.teacherReport({ ledger, teacherId: userId, config: { rules: toRules(kpi.rules), loyaltyEnabled: kpi.loyaltyEnabled }, inPeriod: inMonth, withLines: true });
  const projectedIds = new Set(projected.map((l) => l.id));
  let heldN = 0; let upcomingN = 0; let coveredAmt = 0; let waitingAmt = 0; let coveredN = 0; let waitingN = 0;
  const rows = r.rows.map((row) => {
    let held = 0; let upcoming = 0; let covered = 0; let waiting = 0; let coveredAmount = 0; let waitingAmount = 0;
    for (const ln of row.lines || []) {
      if (ln.kind === 'trial') continue;
      if (projectedIds.has(ln.lessonId)) upcoming++; else held++;
      if (ln.kind === 'paid') { covered++; coveredAmount += ln.amount; } else { waiting++; waitingAmount += ln.amount; }
    }
    heldN += held; upcomingN += upcoming; coveredN += covered; waitingN += waiting; coveredAmt += coveredAmount; waitingAmt += waitingAmount;
    const st = data.sById.get(row.student.id);
    const { lines, ...rest } = row;
    return { ...rest, group: data.gById.get(row.student.groupId)?.name || '', held, upcoming, covered, waiting, coveredAmount: Math.round(coveredAmount), waitingAmount: Math.round(waitingAmount), paidUntil: st?.dueDate || '' };
  });
  rows.sort((a, b) => b.waitingAmount - a.waitingAmount || a.student.name.localeCompare(b.student.name));
  const fixed = kpi.fixedActive ? Math.round((Number(kpi.fixed) || 0) * workShares(monthPeriod(month), cfg.starts[userId], cfg.ends[userId])) : 0;
  const kpiPlanned = Math.max(r.total, earnedNow);
  return {
    month, today,
    lessons: { planned: heldN + upcomingN, held: heldN, upcoming: upcomingN, unmarked, covered: coveredN, waiting: waitingN },
    fixed, kpiPlanned, kpiEarned: earnedNow, kpiRemaining: Math.max(0, kpiPlanned - earnedNow), totalPlanned: fixed + kpiPlanned,
    coveredAmount: Math.round(coveredAmt), waitingAmount: Math.round(waitingAmt), incomplete: r.pending, rows,
  };
}

// ============================================================ a person's report
export function memberReport(userId, period, cfg = loadConfig(), opts = {}) {
  const data = readData();
  const ledger = ledgerAt(data, period.asOf);
  const e = memberEarnings(cfg, data, ledger, userId, period);
  const u = data.users.get(userId);
  const paidRows = liveTx().filter((t) => t.staffId === userId && salaryInPeriod(t, period));
  const paid = sum(paidRows, (t) => t.amount);
  // Paid ahead in the months before: only when the period starts on the 1st (a month, or a range from the 1st).
  let advance = 0; let advanceRows = [];
  const firstMonth = period.months[0]?.month;
  if (firstMonth && period.from === `${firstMonth}-01`) {
    advance = salaryCarryInto(cfg, data, userId, firstMonth);
    advanceRows = liveTx().filter((t) => t.type === 'salary' && t.staffId === userId && t.date <= todayIso() && salaryMonthOf(t) === prevMonth(firstMonth));
  }
  const balance = e.earned - paid - advance;
  const monthPast = period.wholeMonth && monthEnd(period.month) < todayIso();
  const lite = (g) => ({ id: g.id, name: g.name, students: data.studentList.filter((s) => s.groupId === g.id && s.status !== 'archived').length });
  const liveGroups = data.groupList.filter((g) => !data.off.has(g.id));
  const asListed = (g) => supportTeachersOf(g).includes(userId);
  const roles = {
    main: liveGroups.filter((g) => mainTeachersOf(g).includes(userId)).map(lite),
    support: liveGroups.filter((g) => g.assistant?.staffId === userId || asListed(g)).map(lite),
    // saved both ways before this rule existed: paid as support only
    clash: liveGroups.filter((g) => g.assistant?.staffId === userId && (g.teacherIds || []).includes(userId)).map((g) => g.name),
  };
  // Support pay comes from the assistant rates in the person's salary settings; without them the support lessons earn nothing.
  roles.supportNoRate = roles.support.length > 0 && !cfg.kpi[userId]?.assistantEnabled;
  const plan = period.wholeMonth && !e.kept && !e.missing ? teacherMonthPlan(cfg, data, ledger, userId, period.month, e.kpi) : null;
  return {
    plan, roles,
    userId, name: u?.name || '—', email: u?.email || '', roleName: getRole(u?.role)?.name || '', cat: cfg.assignments[userId] || '', member: userId in cfg.assignments,
    start: cfg.starts[userId] || '', end: cfg.ends[userId] || '', kpi: cfg.kpi[userId] || null,
    period: { from: period.from, to: period.to, wholeMonth: period.wholeMonth },
    // An operator / admin on the Sales KPI gets their card. A person who is the responsible admin for online or offline trials
    // sees the admin view of their trials even before the KPI is switched to Sales (it only shows; their pay is unchanged).
    sales: cfg.kpi[userId]?.mode === 'sales'
      ? sellerCard(cfg.kpi[userId], userId, period.wholeMonth ? period.month : period.to.slice(0, 7), { withConversion: Boolean(opts.withConversion) })
      : (() => { const a = trialAdminIds(); return a.online === userId || a.offline === userId; })()
        ? sellerCard({ forceRole: 'admin', salesHistory: [] }, userId, period.wholeMonth ? period.month : period.to.slice(0, 7), { withConversion: Boolean(opts.withConversion) })
        : null,
    assistant: e.assistant || null,
    fixed: e.fixed, kpiTotal: e.kpi, total: e.earned, incomplete: e.incomplete, missing: e.missing, mode: e.mode, lessonsHeld: e.lessonsHeld, rows: e.rows, lines: e.lines || [],
    payments: paidRows.map((t) => ({ id: t.id, date: t.date, amount: t.amount, salaryMonth: salaryMonthOf(t) })).sort((a, b) => a.date.localeCompare(b.date)),
    paid, advance, balance, monthPast, carryOut: monthPast && balance < 0 ? -balance : 0,
    closed: period.wholeMonth && !e.incomplete && (balance === 0 || (balance < 0 && monthPast)) && paid + advance > 0,
  };
}

// Who is in a group and how many package lessons each has left (for the group's attendance screen).
export function groupLessonsLeft(groupId) {
  const data = readData();
  const ledger = ledgerAt(data, todayIso());
  return data.studentList.filter((s) => s.groupId === groupId && s.status !== 'archived').map((s) => {
    const it = ledger.get(s.id);
    return { id: s.id, name: s.name, trial: Boolean(s.isTrial), onBreak: isOnBreak(s), remaining: it ? it.remainingLessons : null, debt: it ? it.debtLessons : 0 };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function studentCard(studentId) {
  const data = readData();
  const ledger = ledgerAt(data, todayIso());
  const item = ledger.get(studentId);
  const s = data.sById.get(studentId);
  if (!s) return null;
  const g = data.gById.get(s.groupId);
  if (!item) return { id: s.id, name: s.name, group: g?.name || '', trial: Boolean(s.isTrial), noLedger: true };
  const sum_ = K.studentSummary(item, todayIso());
  const thisMonth = todayIso().slice(0, 7);
  return {
    id: s.id, name: s.name, group: g?.name || '', level: g?.level || '', tariff: data.tById.get(g?.tariffId)?.name || '', tariffPrice: item.student.tariffPrice, packageLessons: item.student.packageLessons,
    teachers: (g?.teacherIds || []).map((id) => data.users.get(id)?.name).filter(Boolean), joinedOn: item.student.memberships[0].from,
    trialUntil: item.student.trialUntil, pauses: item.student.pauses, summary: sum_,
    packages: item.packages.map((p) => ({ id: p.id, paidAt: p.paidAt, paidAmount: p.paidAmount, lessons: p.lessons, used: p.used, lessonPrice: Math.round(p.lessonPrice), remaining: p.remaining })),
    monthLessons: item.entries.filter((e) => e.date.startsWith(thisMonth)).map((e) => ({ date: e.date, kind: e.kind })),
    assistant: g?.assistant?.staffId ? { name: data.users.get(g.assistant.staffId)?.name || '', declined: declinedOn(s, todayIso()) } : null,
  };
}


// ============================================================ a student's current package, lesson by lesson (the student card)
// The lessons of the package the student is on: those already held (came / absent, from the attendance), then the days still to
// come from the group's calendar, up to the lessons one package has. A fully used package shows as it was.
export function studentPackageView(studentId) {
  const data = readData();
  const today = todayIso();
  const s = data.sById.get(studentId);
  const g = s && data.gById.get(s.groupId);
  const item = ledgerAt(data, today).get(studentId);
  if (!s || !g || !item) return null;
  const N = item.student.packageLessons || 12;
  const pkg = item.currentPackage || item.packages[item.packages.length - 1] || null;
  const paidEntries = item.entries.filter((e) => e.kind !== 'trial');
  const inWindow = pkg ? paidEntries.filter((e) => e.packageId === pkg.id) : paidEntries.filter((e) => e.kind === 'debt');
  // who came: the attendance of every held day of the group
  const att = new Map();
  for (const l of lessons.list()) {
    if (l.groupId !== g.id || l.baseOnly || !l.attendance || !Object.keys(l.attendance).length) continue;
    const d = lessonDate(l); if (d && !att.has(d)) att.set(d, l.attendance);
  }
  const out = inWindow.slice(0, N).map((e, i) => {
    const a = att.get(e.date);
    return { n: i + 1, date: e.date, status: a && presentOf(a[studentId]) === false ? 'absent' : 'came', kind: e.kind };
  });
  // the days still to come (or not marked yet) from the group's calendar
  const after = out.length ? out[out.length - 1].date : (s.createdAt ? tashkentDay(s.createdAt) : today);
  const seen = new Set(out.map((x) => x.date));
  for (let m = after.slice(0, 7), k = 0; out.length < N && k < 6; m = nextMonth(m), k++) {
    for (const d of lessonDays(g, m).days) {
      if (out.length >= N) break;
      if (d <= after || seen.has(d)) continue;
      seen.add(d);
      out.push({ n: out.length + 1, date: d, status: d < today ? 'unmarked' : d === today ? 'today' : 'upcoming', kind: pkg && item.currentPackage ? 'paid' : 'debt' });
    }
  }
  const came = out.filter((x) => x.status === 'came').length;
  const absent = out.filter((x) => x.status === 'absent').length;
  return {
    size: N, lessons: out, came, absent, held: came + absent,
    state: item.currentPackage ? 'running' : pkg ? 'used' : 'none',
    paidAt: pkg ? pkg.paidAt : null, debtLessons: item.debtLessons, remaining: item.remainingLessons,
    from: out[0]?.date || null, to: out[out.length - 1]?.date || null,
  };
}

// ============================================================ validation
function wholeMoney(v, label, min = 0) {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min || n > MAX_MONEY) return { error: `${label} must be a whole number between ${min} and ${MAX_MONEY.toLocaleString('en-US')}` };
  return { value: n };
}
// A part of an operator's rate (trial or stay): one rate, or rates by how many the month has (a step starts "after N").
function salesPart(d, name, { noPercent = false } = {}) {
  if (d === null || d === undefined) return { part: null };
  const rate = (r) => {
    const unit = r?.unit === 'percent' && !noPercent ? 'percent' : 'amount';
    const value = Number(r?.value ?? 0);
    if (!Number.isFinite(value) || value < 0 || (unit === 'percent' && value > 100) || (unit === 'amount' && (!Number.isSafeInteger(value) || value > MAX_MONEY))) return { error: `${name}: check the rate (a percent is 0–100, an amount is a whole number)` };
    return { unit, value: unit === 'percent' ? Math.round(value * 100) / 100 : value };
  };
  const basis = d.basis === 'registration' ? 'registration' : 'payment';
  if (d.mode === 'tiered') {
    if (!Array.isArray(d.tiers) || !d.tiers.length || d.tiers.length > 12) return { error: `${name}: add from 1 to 12 steps` };
    const tiers = [];
    for (const t of d.tiers) { const r = rate(t); if (r.error) return { error: r.error }; tiers.push({ from: Math.max(0, Math.round(Number(t.from) || 0)), ...r }); }
    if (tiers[0].from !== 0 || tiers.slice(1).some((t, i) => !(t.from > tiers[i].from))) return { error: `${name}: the steps must grow (for example 60, 120, 180)` };
    return { part: { mode: 'tiered', basis, apply: d.apply === 'all' ? 'all' : 'marginal', tiers } };
  }
  if (d.mode === 'conversion') {
    if (!Array.isArray(d.tiers) || !d.tiers.length || d.tiers.length > 12) return { error: `${name}: add from 1 to 12 conversion steps` };
    const tiers = [];
    for (const t of d.tiers) {
      const r = rate(t); if (r.error) return { error: r.error };
      const from = Number(t.from) || 0;
      if (!Number.isFinite(from) || from < 0 || from > 100) return { error: `${name}: a conversion step is a percent from 0 to 100` };
      tiers.push({ from: Math.round(from * 10) / 10, ...r });
    }
    if (tiers[0].from !== 0 || tiers.slice(1).some((t, i) => !(t.from > tiers[i].from))) return { error: `${name}: the conversion steps must start at 0% and grow (for example 0, 5, 10, 15)` };
    return { part: { mode: 'conversion', basis, metric: d.metric === 'trial' ? 'trial' : 'qualified', tiers } };
  }
  const r = rate(d); if (r.error) return { error: r.error };
  return { part: { mode: 'fixed', basis, ...r } };
}

// The rules of a lesson-based KPI (also used for the assistant's): a rate for each tariff + level pair.
function checkRules(list, label = 'A person') {
  const tariffIds = new Set(tariffs.list().map((t) => t.id));
  const rules = [];
  if (!Array.isArray(list) || list.length > 30) return { error: `${label} can have at most 30 rules` };
  for (const r of list) {
    const unit = r?.unit === 'amount' ? 'amount' : 'percent';
    const percent = Number(r?.percent ?? 0);
    const amount = Number(r?.amount ?? 0);
    if (unit === 'percent' && (!Number.isFinite(percent) || percent < 0 || percent > 100)) return { error: 'A percent must be a number from 0 to 100' };
    if (unit === 'amount' && (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_MONEY)) return { error: 'An amount per lesson must be a whole number' };
    const levels = [...new Set((Array.isArray(r.levels) ? r.levels : []).map(String))];
    if (!levels.length || levels.some((l) => !LEVELS.includes(l))) return { error: `Every rule needs at least one level from: ${LEVELS.join(', ')}` };
    const ids = [...new Set((Array.isArray(r.tariffs) ? r.tariffs : Array.isArray(r.tariffIds) ? r.tariffIds : []).map(String))];
    if (!ids.length || ids.some((id) => !tariffIds.has(id))) return { error: 'Every rule needs at least one existing tariff' };
    rules.push({ unit, percent: unit === 'percent' ? Math.round(percent * 100) / 100 : 0, amount: unit === 'amount' ? amount : 0, tariffs: ids, levels });
  }
  // One tariff + level pair has one rate only.
  const seen = new Map();
  for (const [i, r] of rules.entries()) {
    for (const t of r.tariffs) for (const l of r.levels) {
      const key = `${t}|${l}`;
      if (seen.has(key) && seen.get(key) !== i) {
        const tn = tariffs.get(t)?.name || t;
        return { error: `Rules ${seen.get(key) + 1} and ${i + 1} both cover ${tn} · ${l}: one tariff and level can have only one rate` };
      }
      seen.set(key, i);
    }
  }
  return { rules };
}

export function validateKpi(raw, prev = null) {
  const k = raw && typeof raw === 'object' ? raw : {};
  const mode = MODES.includes(k.mode) ? k.mode : k.mode === 'payment' ? 'lesson' : 'none';
  const fixed = wholeMoney(k.fixed ?? 0, 'The fixed salary');
  if (fixed.error) return { error: fixed.error };
  const perStudent = wholeMoney(k.perStudent ?? 0, 'The amount per student');
  if (perStudent.error) return { error: perStudent.error };
  let rules = [];
  if (mode === 'lesson') { const r = checkRules(k.rules); if (r.error) return { error: r.error }; rules = r.rules; }
  // The assistant's pay (extra to the main KPI): which sessions count, loyalty bonus, rates by tariff and level.
  let assistant = {};
  if (k.assistantEnabled) {
    const r = checkRules(k.assistantRules, 'The assistant KPI'); if (r.error) return { error: r.error };
    assistant = { assistantEnabled: true, assistantMode: ['all', 'present', 'accepted'].includes(k.assistantMode) ? k.assistantMode : 'all', assistantLoyalty: Boolean(k.assistantLoyalty), assistantRules: r.rules };
  }
  let sales = {};
  if (mode === 'sales') {
    const sale = salesPart(k.salesSale, 'Stay rate', { noPercent: k.salesSale?.basis === 'registration' });
    const trial = salesPart(k.salesTrial, 'Trial rate');
    if (trial.error || sale.error) return { error: trial.error || sale.error };
    const version = { from: todayIso().slice(0, 7), role: k.salesRole === 'admin' ? 'admin' : 'operator', fixed: k.fixedActive ? fixed.value : 0, trial: trial.part, sale: sale.part };
    const keepPrev = prev && prev.mode !== 'sales' ? { mode: prev.mode, rules: prev.rules || [], loyaltyEnabled: Boolean(prev.loyaltyEnabled), perStudent: prev.perStudent || 0, creationUnit: prev.creationUnit, creationPercent: prev.creationPercent } : prev?.prev || null;
    sales = {
      salesSource: k.salesSource === 'bitrix24' ? 'bitrix24' : 'internal',
      salesHistory: (prev?.salesHistory || []).filter((v) => v.from !== version.from).concat([version]).sort((a, b) => a.from.localeCompare(b.from)),
      dailyGoal: prev?.dailyGoal || { enabled: false, trial: null, sale: null }, prev: keepPrev,
    };
  } else if (prev?.salesHistory?.length) sales = { salesHistory: prev.salesHistory }; // kept so the months worked as an operator stay readable
  const creationUnit = k.creationUnit === 'percent' ? 'percent' : 'amount';
  const creationPercent = Number(k.creationPercent ?? 0);
  if (creationUnit === 'percent' && (!Number.isFinite(creationPercent) || creationPercent < 0 || creationPercent > 100)) return { error: 'A percent must be a number from 0 to 100' };
  return { kpi: { mode, fixed: fixed.value, fixedActive: Boolean(k.fixedActive), perStudent: perStudent.value, creationUnit, creationPercent: creationUnit === 'percent' ? Math.round(creationPercent * 100) / 100 : 0, rules, loyaltyEnabled: mode === 'lesson' && Boolean(k.loyaltyEnabled), ...assistant, ...sales } };
}

// ============================================================ importing the old KPI sheet
// { cats, members, assignments, kpi, tariffs, levels } from the academy's KPI sheet. People are matched
// to accounts (by email for "account-<email>", else by name) and tariffs by name, else by price.
// Teachers set to "percent of payments" become lesson-based with the loyalty bonus, as in the report prototype.
export function importKpiFile(data, { lessonMode = true } = {}) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.members) || typeof data.kpi !== 'object' || !data.kpi) {
    return { error: 'This does not look like a KPI settings file' };
  }
  const users = listUsers();
  const byEmail = new Map(users.map((u) => [norm(u.email), u]));
  const realTariffs = tariffs.list();
  const tariffMap = new Map();
  for (const ft of Array.isArray(data.tariffs) ? data.tariffs : []) {
    const name = clean(ft?.name);
    if (!name) continue;
    let hit = realTariffs.find((t) => norm(t.name) === norm(name));
    if (!hit) { const same = realTariffs.filter((t) => Number.isFinite(Number(ft.price)) && t.price === Number(ft.price)); if (same.length === 1) hit = same[0]; }
    tariffMap.set(norm(name), hit?.id || '');
  }
  const idOfTariff = (name) => tariffMap.get(norm(name)) || realTariffs.find((t) => norm(t.name) === norm(name))?.id || '';
  const cats = [];
  const addCat = (c) => { const n = clean(c, 40); if (n && !cats.some((x) => norm(x) === norm(n))) cats.push(n); return cats.find((x) => norm(x) === norm(n)); };
  for (const c of Array.isArray(data.cats) ? data.cats : []) addCat(c);
  const assignments = {}; const kpi = {}; const matched = []; const unmatched = []; const droppedTariffs = new Set(); const droppedLevels = new Set();
  const used = new Set();
  for (const rawId of data.members) {
    const sourceId = clean(rawId, 120);
    if (!sourceId) continue;
    let user = null;
    if (sourceId.startsWith('account-')) user = byEmail.get(norm(sourceId.slice(8))) || null;
    else { const hits = users.filter((u) => norm(u.name).split(/\s+/).includes(norm(sourceId))); if (hits.length === 1) user = hits[0]; }
    if (!user || used.has(user.id)) { unmatched.push(sourceId); continue; }
    used.add(user.id); matched.push({ sourceId, userId: user.id, name: user.name });
    const cat = addCat(data.assignments?.[rawId]) || cats[0] || addCat('Staff');
    assignments[user.id] = cat;
    const k = data.kpi[rawId] || {};
    let mode = ['payment', 'creation', 'none'].includes(k.mode) ? k.mode : 'none';
    const rules = [];
    if (mode === 'payment') {
      for (const r of Array.isArray(k.rules) ? k.rules : []) {
        const levels = (Array.isArray(r.levels) ? r.levels : []).filter((l) => (LEVELS.includes(l) ? true : (droppedLevels.add(l), false)));
        const ids = [];
        for (const tn of Array.isArray(r.tariffs) ? r.tariffs : []) { const id = idOfTariff(tn); if (id) { if (!ids.includes(id)) ids.push(id); } else droppedTariffs.add(String(tn)); }
        if (levels.length && ids.length) rules.push({ unit: 'percent', percent: Number(r.percent) || 0, amount: 0, tariffs: ids, levels });
      }
    }
    const teacherLike = norm(cat) === 'ustozlar' || norm(data.assignments?.[rawId]) === 'ustozlar';
    if (lessonMode && mode === 'payment' && teacherLike) mode = 'lesson';
    kpi[user.id] = { mode, fixed: Math.max(0, Math.round(Number(k.fixed) || 0)), fixedActive: Boolean(k.fixedActive), perStudent: Math.max(0, Math.round(Number(k.perStudent) || 0)), rules, loyaltyEnabled: mode === 'lesson' };
  }
  return { cats, assignments, kpi, matched, unmatched, dropped: { tariffs: [...droppedTariffs], levels: [...droppedLevels] } };
}

// ============================================================ routes
export function registerFinanceRoutes(app) {
  const canGeneral = (req) => accessIds().includes(req.auth.sub);
  const general = [requireAuth, (req, res, next) => (canGeneral(req) ? next() : res.status(403).json({ error: 'You do not have permission to do that' }))];
  const periodOf = (req) => makePeriod(String(req.query.from || ''), String(req.query.to || ''));
  const actorName = (req) => findById(req.auth.sub)?.name || '';
  const bad = (res, msg) => res.status(400).json({ error: msg });

  app.get('/api/finance/access', requireAuth, (req, res) => {
    const cfg = loadConfig();
    res.json({ general: canGeneral(req), member: req.auth.sub in cfg.assignments });
  });

  // ---- the report
  app.get('/api/finance/report', ...general, (req, res) => res.json(buildReport(periodOf(req))));

  app.get('/api/finance/config', ...general, (_req, res) => {
    const cfg = loadConfig();
    const data = readData();
    res.json({
      cfg: { ...cfg, startMonth: defaultStartMonth(cfg, data) },
      users: listUsers().filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role })),
      tariffs: tariffs.list().map((t) => ({ id: t.id, name: t.name, price: t.price, currency: t.currency || 'UZS' })),
      levels: LEVELS, modes: MODES, accounts: ACCOUNTS,
    });
  });

  // ---- a person's own report (anyone listed in the report sees their own)
  app.get('/api/finance/me', requireAuth, (req, res) => {
    const cfg = loadConfig();
    if (!(req.auth.sub in cfg.assignments)) return res.json({ member: false });
    res.json(memberReport(req.auth.sub, periodOf(req), cfg, { withConversion: conversionViewerIds(accessIds(cfg), loadSales()).includes(req.auth.sub) }));
  });
  app.get('/api/finance/member/:userId', ...general, (req, res) => {
    const cfg = loadConfig();
    if (!(req.params.userId in cfg.assignments) && !listUsers().some((u) => u.id === req.params.userId)) return res.status(404).json({ error: 'Person not found' });
    res.json(memberReport(req.params.userId, periodOf(req), cfg, { withConversion: conversionViewerIds(accessIds(cfg), loadSales()).includes(req.auth.sub) }));
  });
  app.get('/api/finance/student/:id', requireAuth, (req, res) => {
    const cfg = loadConfig();
    if (!canGeneral(req) && !(req.auth.sub in cfg.assignments)) return res.status(403).json({ error: 'You do not have permission to do that' });
    const card = studentCard(req.params.id);
    if (!card) return res.status(404).json({ error: 'Student not found' });
    res.json(card);
  });

  // ---- categories
  app.post('/api/finance/cats', ...general, (req, res) => {
    const name = clean(req.body?.name, 40);
    if (!name) return bad(res, 'A category needs a name');
    const cfg = loadConfig();
    if (cfg.cats.some((c) => norm(c) === norm(name))) return bad(res, 'A category with this name already exists');
    if (cfg.cats.length >= 30) return bad(res, 'There can be at most 30 categories');
    cfg.cats.push(name); saveConfig(cfg); res.status(201).json({ cats: cfg.cats });
  });
  app.patch('/api/finance/cats/:name', ...general, (req, res) => {
    const cfg = loadConfig(); const old = req.params.name; const name = clean(req.body?.name, 40);
    if (!cfg.cats.includes(old)) return res.status(404).json({ error: 'Category not found' });
    if (!name) return bad(res, 'A category needs a name');
    if (cfg.cats.some((c) => c !== old && norm(c) === norm(name))) return bad(res, 'A category with this name already exists');
    cfg.cats = cfg.cats.map((c) => (c === old ? name : c));
    for (const [id, c] of Object.entries(cfg.assignments)) if (c === old) cfg.assignments[id] = name;
    if (cfg.recurring[old]) { cfg.recurring[name] = cfg.recurring[old]; delete cfg.recurring[old]; }
    for (const t of bookTx.list()) if (t.category === old && ['category', 'expense'].includes(t.type)) bookTx.update(t.id, { category: name });
    saveConfig(cfg); res.json({ cats: cfg.cats });
  });
  app.delete('/api/finance/cats/:name', ...general, (req, res) => {
    const cfg = loadConfig(); const name = req.params.name;
    if (!cfg.cats.includes(name)) return res.status(404).json({ error: 'Category not found' });
    cfg.cats = cfg.cats.filter((c) => c !== name);
    for (const [id, c] of Object.entries(cfg.assignments)) if (c === name) { delete cfg.assignments[id]; }
    delete cfg.recurring[name];
    saveConfig(cfg); res.status(204).end();
  });
  // "We usually pay": a monthly amount, in UZS or USD at a rate. 0 stops it.
  app.put('/api/finance/cats/:name/recurring', ...general, (req, res) => {
    const cfg = loadConfig(); const name = req.params.name;
    if (!cfg.cats.includes(name)) return res.status(404).json({ error: 'Category not found' });
    const amount = Number(req.body?.amount); const unit = req.body?.unit === 'USD' ? 'USD' : 'UZS';
    const rate = unit === 'USD' ? Number(req.body?.rate) : 1;
    if (!Number.isFinite(amount) || amount < 0) return bad(res, 'Enter the monthly amount');
    if (amount > 0 && (!Number.isFinite(rate) || rate < 1 || !Number.isSafeInteger(Math.round(amount * rate)))) return bad(res, 'Enter the rate: how many UZS is 1 USD');
    if (amount === 0) delete cfg.recurring[name]; else cfg.recurring[name] = { amount, unit, rate };
    saveConfig(cfg); res.json({ recurring: cfg.recurring });
  });

  // ---- expense kinds
  app.put('/api/finance/expense-cats/:name/recurring', ...general, (req, res) => {
    const cfg = loadConfig(); const name = req.params.name;
    if (!cfg.expenseCats.includes(name)) return res.status(404).json({ error: 'Expense not found' });
    const amount = Number(req.body?.amount); const unit = req.body?.unit === 'USD' ? 'USD' : 'UZS';
    const rate = unit === 'USD' ? Number(req.body?.rate) : 1;
    if (!Number.isFinite(amount) || amount < 0) return bad(res, 'Enter the monthly amount');
    if (amount > 0 && (!Number.isFinite(rate) || rate < 1 || !Number.isSafeInteger(Math.round(amount * rate)))) return bad(res, 'Enter the rate: how many UZS is 1 USD');
    if (amount === 0) delete cfg.recurring[name]; else cfg.recurring[name] = { amount, unit, rate };
    saveConfig(cfg); res.json({ recurring: cfg.recurring });
  });
  app.post('/api/finance/expense-cats', ...general, (req, res) => {
    const name = clean(req.body?.name, 40); const cfg = loadConfig();
    if (!name) return bad(res, 'An expense needs a name');
    if (cfg.expenseCats.some((c) => norm(c) === norm(name))) return bad(res, 'This expense already exists');
    cfg.expenseCats.push(name); saveConfig(cfg); res.status(201).json({ expenseCats: cfg.expenseCats });
  });
  app.patch('/api/finance/expense-cats/:name', ...general, (req, res) => {
    const cfg = loadConfig(); const old = req.params.name; const name = clean(req.body?.name, 40);
    if (!cfg.expenseCats.includes(old)) return res.status(404).json({ error: 'Expense not found' });
    if (!name) return bad(res, 'An expense needs a name');
    if (cfg.expenseCats.some((c) => c !== old && norm(c) === norm(name))) return bad(res, 'This expense already exists');
    cfg.expenseCats = cfg.expenseCats.map((c) => (c === old ? name : c));
    if (cfg.recurring[old]) { cfg.recurring[name] = cfg.recurring[old]; delete cfg.recurring[old]; }
    for (const t of bookTx.list()) if (t.type === 'expense' && t.category === old) bookTx.update(t.id, { category: name });
    saveConfig(cfg); res.json({ expenseCats: cfg.expenseCats });
  });
  app.delete('/api/finance/expense-cats/:name', ...general, (req, res) => {
    const cfg = loadConfig();
    if (!cfg.expenseCats.includes(req.params.name)) return res.status(404).json({ error: 'Expense not found' });
    cfg.expenseCats = cfg.expenseCats.filter((c) => c !== req.params.name); delete cfg.recurring[req.params.name]; saveConfig(cfg); res.status(204).end();
  });

  // ---- people in the report
  app.put('/api/finance/members/:userId', ...general, (req, res) => {
    const cfg = loadConfig(); const id = req.params.userId;
    if (!listUsers().some((u) => u.id === id)) return res.status(404).json({ error: 'Account not found' });
    const cat = clean(req.body?.cat, 40) || cfg.assignments[id];
    if (!cfg.cats.includes(cat)) return bad(res, 'Pick a category from the list');
    const start = req.body?.start === undefined ? cfg.starts[id] || todayIso() : String(req.body.start || '');
    const end = req.body?.end === undefined ? cfg.ends[id] || '' : String(req.body.end || '');
    if ((start && !validDate(start)) || (end && !validDate(end))) return bad(res, 'Enter valid dates');
    if (start && end && end < start) return bad(res, 'The last day of work cannot be before the first');
    cfg.assignments[id] = cat; cfg.starts[id] = start; cfg.ends[id] = end;
    // A person moved into Operator gets the operator KPI (values empty until set); the old KPI stays for the months before.
    if (cat === SELLER_CAT && cfg.kpi[id]?.mode !== 'sales') {
      const old = cfg.kpi[id];
      cfg.kpi[id] = { mode: 'sales', fixed: 0, fixedActive: false, perStudent: 0, rules: [], salesSource: 'internal', salesHistory: [], dailyGoal: { enabled: false, trial: null, sale: null }, prev: old && old.mode !== 'none' ? { mode: old.mode, rules: old.rules || [], loyaltyEnabled: Boolean(old.loyaltyEnabled), perStudent: old.perStudent || 0, creationUnit: old.creationUnit, creationPercent: old.creationPercent } : null };
    }
    saveConfig(cfg); res.json({ assignments: cfg.assignments });
  });
  app.delete('/api/finance/members/:userId', ...general, (req, res) => {
    const cfg = loadConfig(); const id = req.params.userId;
    delete cfg.assignments[id]; saveConfig(cfg); res.status(204).end();
  });
  app.put('/api/finance/kpi/:userId', ...general, (req, res) => {
    const cfg = loadConfig(); const id = req.params.userId;
    if (!listUsers().some((u) => u.id === id)) return res.status(404).json({ error: 'Account not found' });
    const v = validateKpi(req.body, cfg.kpi[id]);
    if (v.error) return bad(res, v.error);
    cfg.kpi[id] = v.kpi; saveConfig(cfg); res.json({ kpi: v.kpi });
  });
  // The old KPI sheet. ?preview=1 only says how it would be read.
  app.post('/api/finance/import', ...general, (req, res) => {
    const preview = req.query.preview === '1' || req.body?.preview === true;
    const r = importKpiFile(req.body?.data, { lessonMode: req.body?.lessonMode !== false });
    if (r.error) return bad(res, r.error);
    if (!preview) {
      const cfg = loadConfig();
      for (const c of r.cats) if (!cfg.cats.some((x) => norm(x) === norm(c))) cfg.cats.push(c);
      for (const [id, cat] of Object.entries(r.assignments)) {
        cfg.assignments[id] = cfg.cats.find((x) => norm(x) === norm(cat)) || cat;
        cfg.kpi[id] = r.kpi[id]; cfg.starts[id] ||= todayIso();
      }
      saveConfig(cfg);
    }
    res.json({ preview, ...r });
  });

  // ---- who sees the report, the opening cash and the first month of bookkeeping
  app.get('/api/finance/people-access', ...general, (_req, res) => {
    const cfg = loadConfig();
    res.json({
      reportAccess: accessIds(cfg),
      users: listUsers().filter((u) => u.active !== false).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role })),
    });
  });
  app.put('/api/finance/people-access', ...general, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : null;
    if (!ids) return bad(res, 'ids must be a list');
    const valid = new Set(listUsers().map((u) => u.id));
    if (ids.some((id) => !valid.has(id))) return bad(res, 'Unknown account');
    if (!new Set(ids).size) return bad(res, 'At least one person must keep access');
    const cfg = loadConfig(); cfg.reportAccess = [...new Set(ids)]; saveConfig(cfg); res.json({ reportAccess: cfg.reportAccess });
  });
  app.put('/api/finance/opening', ...general, (req, res) => {
    const date = String(req.body?.date || '');
    if (!validDate(date) || date > todayIso()) return bad(res, 'Pick a day that is not in the future');
    const balances = {};
    for (const a of ACCOUNTS) { const v = Number(req.body?.balances?.[a]); if (!Number.isSafeInteger(v) || v < 0 || v > MAX_MONEY) return bad(res, 'Every cash balance must be a whole number of 0 or more'); balances[a] = v; }
    const cfg = loadConfig(); cfg.cashOpening = { date, balances };
    if (req.body?.startMonth !== undefined) { const sm = String(req.body.startMonth || ''); if (sm && !ISO_MONTH.test(sm)) return bad(res, 'The first month must look like 2026-11'); cfg.startMonth = sm; }
    saveConfig(cfg); res.json({ cashOpening: cfg.cashOpening, startMonth: cfg.startMonth });
  });
  app.put('/api/finance/start-month', ...general, (req, res) => {
    const sm = String(req.body?.startMonth || '');
    if (sm && !ISO_MONTH.test(sm)) return bad(res, 'The first month must look like 2026-11');
    const cfg = loadConfig(); cfg.startMonth = sm; saveConfig(cfg); res.json({ startMonth: sm });
  });

  // ---- closing a month
  app.post('/api/finance/months/:month/close', ...general, (req, res) => {
    const r = closeMonth(req.params.month, actorName(req));
    if (r.error) return res.status(409).json({ error: r.error });
    res.json(r);
  });
  app.delete('/api/finance/months/:month/close', ...general, (req, res) => {
    const cfg = loadConfig();
    if (!cfg.closed?.[req.params.month]) return res.status(404).json({ error: 'This month is not closed' });
    const rest = { ...cfg.closed }; delete rest[req.params.month]; cfg.closed = rest; saveConfig(cfg); res.status(204).end();
  });

  // ---- the cash book
  app.get('/api/finance/transactions', ...general, (req, res) => {
    const period = periodOf(req);
    const cancelled = req.query.cancelled === '1';
    const type = String(req.query.type || '');
    const data = readData();
    let items = bookTx.list().filter((t) => period.has(t.date) && Boolean(t.cancelledAt) === cancelled && (!type || type === 'all' || t.type === type));
    const students_ = type === 'income' || type === 'all' || !type ? data.income.filter((t) => !cancelled && period.has(t.date)).map((t) => ({
      id: `income:${t.id}`, type: 'income', date: t.date, time: t.createdAt ? new Date(Date.parse(t.createdAt) + 5 * 3600 * 1000).toISOString().slice(11, 16) : '', amount: t.amount, payee: t.studentName || '', from: t.account, parts: Array.isArray(t.parts) && t.parts.length ? t.parts : undefined, to: '', note: t.note || '', actor: t.actorName || '', readonly: true,
    })) : [];
    if (type === 'income') items = [];
    res.json({ items: [...items, ...students_].sort((a, b) => `${b.date}${b.time || ''}`.localeCompare(`${a.date}${a.time || ''}`)) });
  });
  app.post('/api/finance/transactions', ...general, (req, res) => {
    const b = req.body || {};
    const cfg = loadConfig();
    const type = String(b.type || '');
    if (!TX_TYPES.includes(type)) return bad(res, `type must be one of: ${TX_TYPES.join(', ')}`);
    const amount = Number(b.amount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_MONEY) return bad(res, 'The amount must be a whole number greater than 0');
    const date = type === 'salary' ? todayIso() : String(b.date || todayIso());
    if (!validDate(date)) return bad(res, 'Enter a valid date');
    const from = String(b.from || 'cash');
    if (!ACCOUNTS.includes(from)) return bad(res, 'Pick a cash account');
    const row = { type, date, amount, from, to: '', note: clean(b.note, 200), staffId: null, salaryMonth: null, category: null, payee: '' };
    if (type === 'transfer') {
      const to = String(b.to || '');
      if (!ACCOUNTS.includes(to) || to === from) return bad(res, 'Pick two different cash accounts');
      row.to = to; row.payee = clean(b.payee, 80);
    } else if (type === 'salary') {
      const id = String(b.staffId || '');
      if (!(id in cfg.assignments)) return bad(res, 'Pick a person from the report');
      row.staffId = id; row.payee = findById(id)?.name || '';
      const sm = String(b.salaryMonth || date.slice(0, 7));
      if (!ISO_MONTH.test(sm)) return bad(res, 'The salary month must look like 2026-11');
      row.salaryMonth = sm;
    } else if (type === 'expense') {
      const cat = String(b.category || '');
      if (!cfg.expenseCats.includes(cat) && !cfg.cats.some((c) => c === cat && isRentCat(cfg, c))) return bad(res, 'Pick an expense from the list');
      row.category = cat; row.payee = cat;
    } else if (type === 'category') {
      const cat = String(b.category || '');
      if (!cfg.cats.includes(cat)) return bad(res, 'Pick a category from the list');
      row.category = cat; row.payee = cat;
    } else row.payee = clean(b.payee, 80);
    if ((type === 'withdraw' || type === 'cashin') && !row.payee) return bad(res, 'Say who it is for / where it comes from');
    const now = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
    const item = bookTx.create({ ...row, time: now.slice(11, 16), actorId: req.auth.sub, actor: actorName(req) });
    res.status(201).json({ item });
  });
  app.post('/api/finance/transactions/:id/cancel', ...general, (req, res) => {
    const t = bookTx.get(req.params.id);
    if (!t) return res.status(404).json({ error: 'Entry not found' });
    if (t.cancelledAt) return res.status(409).json({ error: 'This entry is already cancelled' });
    const item = bookTx.update(t.id, { cancelledAt: new Date().toISOString(), cancelledBy: actorName(req) });
    res.json({ item });
  });

  // ---- Excel
  app.get('/api/finance/report/export', ...general, (req, res) => {
    const period = periodOf(req);
    const r = buildReport(period);
    const rows = [];
    for (const c of r.salaries.cats) {
      rows.push({ cat: c.name, name: '', calculated: c.calculated, given: c.given });
      for (const m of c.members) rows.push({ cat: c.name, name: m.name, calculated: m.calculated, given: m.given });
    }
    sendXlsx(res, `hisobot-${period.from}_${period.to}.xlsx`, [
      { name: 'Summary', columns: [{ header: 'Indicator', key: 'k', width: 38 }, { header: 'Amount', key: 'v', width: 20 }], rows: [
        { k: 'Gross revenue — planned', v: r.revenue.expected }, { k: 'Gross revenue — received', v: r.revenue.collected }, { k: 'Discounts', v: r.revenue.discounts }, { k: 'Cash on hand', v: r.cash.total },
        { k: 'Salaries — calculated', v: r.salaries.calculated }, { k: 'Salaries — given', v: r.salaries.given }, { k: 'Expenses', v: r.expenses.given },
        { k: 'Unearned lessons (paid, not taught)', v: r.result.unearned.amount }, { k: 'Debt lessons (taught, not paid)', v: r.result.debt.amount },
        { k: 'Net profit', v: r.result.profit ?? '' }, { k: 'Withdrawn', v: r.result.withdraw }, { k: 'Profit left', v: r.result.left ?? '' },
      ] },
      { name: 'Salaries', columns: [{ header: 'Category', key: 'cat', width: 20 }, { header: 'Name', key: 'name', width: 30 }, { header: 'Calculated', key: 'calculated', width: 18 }, { header: 'Given', key: 'given', width: 18 }], rows },
      { name: 'Daily income', columns: [{ header: 'Date', key: 'date', width: 14 }, { header: 'Day', key: 'day', width: 8 }, { header: 'Payments', key: 'count', width: 11 }, { header: 'Cash', key: 'cash', width: 16 }, { header: 'Card', key: 'card', width: 16 }, { header: 'Terminal', key: 'terminal', width: 16 }, { header: 'Received', key: 'total', width: 18 }], rows: [
        ...r.revenue.daily.map((d) => ({ date: d.date, day: WEEKDAYS_EN[new Date(`${d.date}T00:00:00Z`).getUTCDay()], count: d.count, cash: d.cash, card: d.card, terminal: d.terminal, total: d.total })),
        { date: 'Total', day: '', count: sum(r.revenue.daily, (d) => d.count), cash: sum(r.revenue.daily, (d) => d.cash), card: sum(r.revenue.daily, (d) => d.card), terminal: sum(r.revenue.daily, (d) => d.terminal), total: sum(r.revenue.daily, (d) => d.total) },
      ] },
    ]);
  });
}
