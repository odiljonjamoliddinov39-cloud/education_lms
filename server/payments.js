import { createCollection } from './collection.js';
import { getSetting, setSetting } from './settings.js';
import { isHoliday, holidayName, holidaysOfYear, validateOverrides, saveOverrides, getOverrides } from './holidays.js';
import { requireAuth } from './auth.js';
import { hasPermission } from './roles.js';
import { findById } from './store.js';
import { groups, students, isArchived, isOnBreak, inactiveGroupIds } from './entities.js';
import { LEVELS } from './levels.js';

// Payments: tariffs, a lesson calendar per group and month, and each
// student's account worked out from their payment deadline.
//
// The model (matches the academy's own sheet):
//   dueDate = "paid up to and including this day" (lessons ON it are covered)
//   owed    = price ÷ lessons in the month × lessons AFTER dueDate this month,
//             plus the same for any earlier month the deadline left behind
//   advance = lessons already covered in months after the current one
//   a cash payment buys lessons and moves dueDate forward to the last lesson
//   it pays for; a leftover smaller than one lesson stays as `credit`.
// The mode setting only picks which view the dashboard shows.

const tariffs = createCollection('tariffs');
const cashTx = createCollection('cashTransactions');

// The student's newest payment that was not voided: where their paid-until date was moved to, and from.
export function lastPaymentOf(studentId) {
  return cashTx.list().filter((t) => t.studentId === studentId && !t.voidedAt && t.dueAfter)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null;
}
// A save from a screen that was opened before a payment brings back the date from before it. This tells that apart from a real
// change: the date being written is on or before the one the payment started from, while the student is still on what it set.
export function staleDueDate(student, writtenDue) {
  const last = lastPaymentOf(student.id);
  if (!last || !writtenDue || writtenDue === student.dueDate) return null;
  // someone set the date by hand after that payment: it is theirs, not an old window's
  if (student.dueDateManualAt && student.dueDateManualAt > String(last.createdAt)) return null;
  return student.dueDate === last.dueAfter && writtenDue <= (last.dueBefore || '') ? last : null;
}
// The same kind of overwrite that already happened: the student is on a date from before their latest payment.
export function paymentDueDateHeal(student) {
  const last = lastPaymentOf(student.id);
  if (!last || !/^\d{4}-\d{2}-\d{2}$/.test(student.dueDate || '')) return null;
  // a date someone set by hand after the last payment stays
  if (student.dueDateManualAt && student.dueDateManualAt > String(last.createdAt)) return null;
  return student.dueDate < last.dueAfter && student.dueDate <= (last.dueBefore || '') ? last : null;
}

const CURRENCIES = ['UZS', 'USD', 'RUB'];
const METHODS = ['cash', 'card', 'transfer', 'other', 'split'];
const CASH_ACCOUNTS = ['cash', 'card', 'terminal'];
const MODES = ['legacy', 'new'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_MONEY = 1_000_000_000;
const MAX_BACK_MONTHS = 24;
const MAX_AHEAD_MONTHS = 36;
// One payment (the tariff price) buys a fixed number of lessons (the tariff's "lessons per payment", 12 when blank), however many
// days the month has: a lesson costs price ÷ that number, and the paid-until date is the last lesson day the money reaches.
export const LESSONS_PER_PAYMENT = 12;
const DAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// ---------- dates (the academy runs on Tashkent time, UTC+5) ----------
export function todayIso(now = Date.now()) {
  return new Date(now + 5 * 3600 * 1000).toISOString().slice(0, 10);
}
const monthOf = (date) => date.slice(0, 7);
const validDate = (d) => typeof d === 'string' && ISO_DATE.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
function monthIndex(month) {
  const [y, m] = month.split('-').map(Number);
  return y * 12 + m - 1;
}
const monthFromIndex = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
export function monthDates(month) {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

// ---------- calendar: lesson days of a group in a month ----------
export function groupWeekdays(group) {
  const set = new Set();
  for (const s of group?.sessions || []) {
    const days = Array.isArray(s.days) ? s.days : s.day ? [s.day] : [];
    for (const d of days) if (DAY_INDEX[d] !== undefined) set.add(DAY_INDEX[d]);
  }
  return set;
}
// Days someone marked for that month win; otherwise the group's weekly
// schedule is used as the starting point; no schedule and nothing marked
// means the month is unknown.
// A month never counts more than MAX_LESSONS_PER_MONTH lessons: a Mon/Wed/Fri group has 13
// or 14 such days in some months, but only the first 12 are lessons for billing.
export const MAX_LESSONS_PER_MONTH = 12;
// How many lessons a month of this group counts: it follows the plan (tariff) the group is linked to. The plan says how many
// lessons one payment buys; that is also the most a month bills. Blank = the standard 12.
export function monthLessonCap(group) {
  const n = group?.tariffId ? tariffs.get(group.tariffId)?.lessonsPerPayment : undefined;
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : MAX_LESSONS_PER_MONTH;
}
// Every weekday of the group's schedule in the month that is not a public holiday.
export function candidateDays(group, month) {
  const wd = groupWeekdays(group);
  return monthDates(month).filter((d) => wd.has(weekdayOf(d)) && !isHoliday(d));
}
// The lesson days that follow the schedule: the first 12 candidates. A holiday (or a
// day switched off) is skipped, so the next weekday of the group takes its place.
export function scheduleDays(group, month) {
  return candidateDays(group, month).slice(0, monthLessonCap(group));
}
export function lessonDays(group, month) {
  const marked = group?.calendar?.[month];
  if (Array.isArray(marked)) return { days: [...marked].sort().slice(0, monthLessonCap(group)), source: 'marked' };
  const wd = groupWeekdays(group);
  if (wd.size === 0) return { days: [], source: 'none' };
  return { days: scheduleDays(group, month), source: 'schedule' };
}

// ---------- prices ----------
export function priceFor(tariff, month) {
  const history = (tariff.priceHistory || []).slice().sort((a, b) => a.from.localeCompare(b.from));
  let price = tariff.price;
  if (history.length) {
    price = history[0].price;
    for (const h of history) if (h.from <= month) price = h.price;
  }
  return price;
}
// A trial (probniy) student pays the tariff's own trial price.
function unitPrice(tariff, month, trial) {
  if (trial) return Number.isSafeInteger(tariff.trialPrice) ? tariff.trialPrice : null;
  return priceFor(tariff, month);
}
const netOf = (price, discount) => Math.max(0, price - Math.min(Math.max(0, discount || 0), price));
// Cost of the first j of L lessons. Always taken as a running total so
// that paying the shown amount settles it to the last sum.
const cum = (net, j, L) => Math.round((net * j) / L);
// How many lessons one payment of the price buys, for a month with L lessons.
export function lessonsPerPayment(tariff) {
  // A plan buys a fixed number of lessons. Blank, and the old "whole month" setting (0), count as the standard 12.
  const n = tariff?.lessonsPerPayment;
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : LESSONS_PER_PAYMENT;
}

// ---------- probniy (trial) money ----------
// What a trial student has paid so far, in the tariff's currency (voided
// entries and entries already credited to a fee are not counted).
export function trialPaidOf(student, currency) {
  const all = cashTx.list().filter((t) => t.studentId === student.id && !t.voidedAt && !t.trialCreditedAt);
  const cur = currency || all[0]?.currency || 'UZS';
  const rows = all.filter((t) => t.currency === cur);
  return { rows, amount: rows.reduce((sum, t) => sum + (t.amount || 0), 0), currency: cur };
}
const addDaysIso = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// Continuing after the trial: whatever the student paid for the trial is taken
// off the group's regular fee. Their regular account starts the day before
// today, and the trial money buys lessons at the regular price from there.
function continuePlan(student, ctx) {
  const group = ctx.groupsById.get(student.groupId);
  const tariff = group ? ctx.tariffsById.get(group.tariffId) : null;
  const paid = trialPaidOf(student, tariff?.currency);
  const main = { ...student, isTrial: false, dueDate: addDaysIso(ctx.today, -1), credit: 0 };
  const plan = tariff ? planPayment(main, paid.amount, ctx) : null;
  const after = plan ? { ...main, dueDate: plan.newDue, credit: plan.credit } : { ...main, credit: paid.amount };
  const acc = computeAccount(after, ctx);
  return { paid, main, plan, after, acc, tariff };
}

// ---------- account ----------
export function computeAccount(student, ctx) {
  const month = monthOf(ctx.today);
  const trial = Boolean(student.isTrial);
  const group = ctx.groupsById.get(student.groupId);
  const tariff = group ? ctx.tariffsById.get(group.tariffId) : null;
  const base = { studentId: student.id, groupId: student.groupId, trial, dueDate: student.dueDate || '', credit: student.credit || 0 };
  // On a break: no debt, nothing to work out until they come back.
  if (isOnBreak(student)) {
    return { ...base, status: 'break', owed: 0, previousDebt: 0, currentRemaining: 0, advance: 0, breakSince: student.breakSince || '' };
  }
  if (!group) return { ...base, status: 'undetermined', reason: 'no_group' };
  if (!tariff) return { ...base, status: 'undetermined', reason: 'no_tariff' };
  const currency = tariff.currency;
  const price = unitPrice(tariff, month, trial);
  if (price === null) return { ...base, currency, status: 'undetermined', reason: 'no_trial_price' };
  const discount = Math.min(Math.max(0, Number(student.discount) || 0), price);
  const withMoney = { ...base, currency, price, discount, tuition: netOf(price, discount) };

  const due = student.dueDate;
  if (!validDate(due)) return { ...withMoney, status: 'undetermined', reason: 'no_date' };
  const dueMonthIdx = monthIndex(monthOf(due));
  const curIdx = monthIndex(month);
  if (curIdx - dueMonthIdx > MAX_BACK_MONTHS) return { ...withMoney, status: 'undetermined', reason: 'date_too_old' };

  const cost = (m) => netOf(unitPrice(tariff, m, trial), discount);
  let previousDebt = 0;
  let currentRemaining = 0;
  for (let i = dueMonthIdx; i <= curIdx; i++) {
    const m = monthFromIndex(i);
    const { days, source } = lessonDays(group, m);
    if (source === 'none') return { ...withMoney, status: 'undetermined', reason: 'no_calendar', reasonMonth: m };
    const L = days.length;
    if (L === 0) continue;
    const covered = days.filter((d) => d <= due).length;
    const N = lessonsPerPayment(tariff);
    const remaining = cum(cost(m), L, N) - cum(cost(m), covered, N);
    if (m < month) previousDebt += remaining;
    else currentRemaining += remaining;
  }
  let advance = 0;
  for (let i = curIdx + 1; i <= dueMonthIdx; i++) {
    const m = monthFromIndex(i);
    const { days, source } = lessonDays(group, m);
    if (source === 'none') return { ...withMoney, status: 'undetermined', reason: 'no_calendar', reasonMonth: m };
    if (days.length) advance += cum(cost(m), days.filter((d) => d <= due).length, lessonsPerPayment(tariff));
  }
  const cur = lessonDays(group, month);
  const status = previousDebt > 0 ? 'overdue' : currentRemaining > 0 ? 'pending' : advance > 0 ? 'advance' : 'paid';
  return {
    ...withMoney, status, previousDebt, currentRemaining, advance, owed: previousDebt + currentRemaining,
    lessonsThisMonth: cur.days.length, calendarSource: cur.source, lessonsPerPayment: lessonsPerPayment(tariff),
  };
}

// What a payment buys: walks lesson by lesson forward from the deadline.
export function planPayment(student, amount, ctx) {
  const group = ctx.groupsById.get(student.groupId);
  const tariff = group ? ctx.tariffsById.get(group.tariffId) : null;
  const trial = Boolean(student.isTrial);
  const due = student.dueDate;
  if (!group || !tariff || !validDate(due)) return null;
  const discount = Math.max(0, Number(student.discount) || 0);
  let money = amount + (student.credit || 0);
  let newDue = due;
  let lessons = 0;
  const startIdx = monthIndex(monthOf(due));
  for (let i = startIdx; i < startIdx + MAX_AHEAD_MONTHS; i++) {
    const m = monthFromIndex(i);
    const price = unitPrice(tariff, m, trial);
    if (price === null) return null;
    const net = netOf(price, discount);
    const { days, source } = lessonDays(group, m);
    if (source === 'none') return null;
    const L = days.length;
    if (L === 0) continue;
    if (net === 0) return { newDue: due, credit: money, lessons: 0 };
    let j = days.filter((d) => d <= newDue).length;
    const N = lessonsPerPayment(tariff);
    while (j < L) {
      const step = cum(net, j + 1, N) - cum(net, j, N);
      if (step > money) return { newDue, credit: money, lessons };
      money -= step;
      j += 1;
      lessons += 1;
      newDue = days[j - 1];
    }
  }
  return { newDue, credit: money, lessons };
}

// ---------- settings ----------
export function paymentSettings() {
  const mode = getSetting('paymentMode');
  return { mode: MODES.includes(mode) ? mode : 'legacy', requireReceipt: getSetting('paymentRequireReceipt') !== false };
}
function isHttpUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

function context() {
  return {
    today: todayIso(),
    groupsById: new Map(groups.list().map((g) => [g.id, g])),
    tariffsById: new Map(tariffs.list().map((t) => [t.id, t])),
  };
}

export function registerPaymentRoutes(app, { isScopedToOwnGroups, assignedGroupIds, canManageGroup, onDueDateChanged }) {
  const perm = (req) => hasPermission(req.auth.role, 'payments');
  const canRead = (req) => perm(req) || hasPermission(req.auth.role, 'students');
  const deny = (res) => res.status(403).json({ error: 'You do not have permission to do that' });
  const readGuard = (req, res, next) => (canRead(req) ? next() : deny(res));
  const writeGuard = (req, res, next) => (perm(req) ? next() : deny(res));
  const actorName = (req) => findById(req.auth.sub)?.name || '';

  function visibleStudents(req) {
    // Students of an inactive group are not part of any account, total or list.
    const offGroups = inactiveGroupIds();
    let roster = students.list().filter((s) => !isArchived(s) && !offGroups.has(s.groupId));
    if (isScopedToOwnGroups(req.auth)) {
      const allowed = new Set(assignedGroupIds(req.auth.sub));
      roster = roster.filter((s) => allowed.has(s.groupId));
    }
    return roster;
  }
  function lastReceipt(studentId) {
    const tx = cashTx.list().filter((t) => t.studentId === studentId && !t.voidedAt && t.receiptUrl).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return tx?.receiptUrl || '';
  }

  // ----- settings -----
  app.get('/api/payments/settings', requireAuth, readGuard, (_req, res) => res.json(paymentSettings()));
  app.put('/api/payments/settings', requireAuth, writeGuard, (req, res) => {
    const { mode, requireReceipt } = req.body || {};
    if (mode !== undefined) {
      if (!MODES.includes(mode)) return res.status(400).json({ error: `mode must be one of: ${MODES.join(', ')}` });
      setSetting('paymentMode', mode);
    }
    if (requireReceipt !== undefined) setSetting('paymentRequireReceipt', Boolean(requireReceipt));
    res.json(paymentSettings());
  });

  // ----- tariffs (price per month, plus the probniy price) -----
  app.get('/api/payments/tariffs', requireAuth, readGuard, (_req, res) => {
    res.json({ items: tariffs.list().map((t) => ({ ...t, usedBy: groups.list().filter((g) => g.tariffId === t.id).length })) });
  });
  // The CEFR levels a tariff is for, as a range (an "A1-C2" tariff covers several).
  function validLevels(body, existing) {
    let from = body.levelFrom !== undefined ? String(body.levelFrom || '').trim().toUpperCase() : (existing?.levelFrom || '');
    let to = body.levelTo !== undefined ? String(body.levelTo || '').trim().toUpperCase() : (existing?.levelTo || '');
    if ((from && !LEVELS.includes(from)) || (to && !LEVELS.includes(to))) return { error: `Level must be one of: ${LEVELS.join(', ')}` };
    if (from && !to) to = from;
    if (to && !from) from = to;
    if (from && LEVELS.indexOf(from) > LEVELS.indexOf(to)) return { error: 'The first level cannot come after the last level' };
    return { levelFrom: from, levelTo: to };
  }
  function validTariff(body, existing) {
    const name = body.name !== undefined ? String(body.name).trim() : existing?.name;
    if (!name || name.length > 80) return { error: 'Tariff name is required (max 80 characters)' };
    if (tariffs.list().some((t) => t.id !== existing?.id && t.name.toLowerCase() === name.toLowerCase())) return { error: 'A tariff with this name already exists' };
    const price = body.price !== undefined ? Number(body.price) : existing?.price;
    if (!Number.isSafeInteger(price) || price < 0 || price > MAX_MONEY) return { error: 'Price must be a whole number between 0 and 1,000,000,000' };
    let trialPrice = existing?.trialPrice ?? null;
    if (body.trialPrice !== undefined) {
      if (body.trialPrice === null || body.trialPrice === '') trialPrice = null;
      else {
        trialPrice = Number(body.trialPrice);
        if (!Number.isSafeInteger(trialPrice) || trialPrice < 0 || trialPrice > MAX_MONEY) return { error: 'Probniy price must be a whole number between 0 and 1,000,000,000' };
      }
    }
    const currency = body.currency || existing?.currency || 'UZS';
    if (!CURRENCIES.includes(currency)) return { error: `currency must be one of: ${CURRENCIES.join(', ')}` };
    // Lessons one payment buys: blank = the standard 12. (0, the old "whole month", is no longer accepted.)
    let lessonsPerPay = existing?.lessonsPerPayment ?? null;
    if (body.lessonsPerPayment !== undefined) {
      if (body.lessonsPerPayment === null || body.lessonsPerPayment === '') lessonsPerPay = null;
      else {
        lessonsPerPay = Number(body.lessonsPerPayment);
        if (!Number.isInteger(lessonsPerPay) || lessonsPerPay < 1 || lessonsPerPay > 31) return { error: 'Lessons per payment must be a whole number from 1 to 31 (leave it empty for 12)' };
      }
    }
    const lv = validLevels(body, existing);
    if (lv.error) return { error: lv.error };
    return { name, price, trialPrice, currency, lessonsPerPayment: lessonsPerPay, levelFrom: lv.levelFrom, levelTo: lv.levelTo };
  }
  app.post('/api/payments/tariffs', requireAuth, writeGuard, (req, res) => {
    const v = validTariff(req.body || {});
    if (v.error) return res.status(400).json({ error: v.error });
    res.status(201).json({ item: tariffs.create({ ...v, priceHistory: [] }) });
  });
  app.patch('/api/payments/tariffs/:id', requireAuth, writeGuard, (req, res) => {
    const existing = tariffs.get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Tariff not found' });
    const body = req.body || {};
    const v = validTariff(body, existing);
    if (v.error) return res.status(400).json({ error: v.error });
    const patch = { name: v.name, currency: v.currency, trialPrice: v.trialPrice, lessonsPerPayment: v.lessonsPerPayment, levelFrom: v.levelFrom, levelTo: v.levelTo };
    if (v.price !== existing.price) {
      // A price change says from which month it counts, so months already
      // billed keep the price they had.
      const from = body.effectiveFrom || monthOf(todayIso());
      if (!ISO_MONTH.test(from)) return res.status(400).json({ error: 'effectiveFrom must look like 2026-11' });
      const history = (existing.priceHistory?.length ? existing.priceHistory : [{ from: '0000-01', price: existing.price }]).filter((h) => h.from !== from);
      history.push({ from, price: v.price });
      patch.priceHistory = history.sort((a, b) => a.from.localeCompare(b.from));
      patch.price = v.price;
    }
    res.json({ item: tariffs.update(existing.id, patch) });
  });
  app.delete('/api/payments/tariffs/:id', requireAuth, writeGuard, (req, res) => {
    const t = tariffs.get(req.params.id);
    if (!t) return res.status(404).json({ error: 'Tariff not found' });
    const n = groups.list().filter((g) => g.tariffId === t.id).length;
    if (n > 0) return res.status(409).json({ error: `This tariff is used by ${n} group(s). Move them to another tariff first.` });
    tariffs.remove(t.id);
    res.status(204).end();
  });

  // ----- a group's tariff -----
  app.patch('/api/payments/groups/:id', requireAuth, writeGuard, (req, res) => {
    const group = groups.get(req.params.id);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const { tariffId } = req.body || {};
    if (tariffId && !tariffs.get(tariffId)) return res.status(400).json({ error: 'That tariff does not exist' });
    res.json({ item: groups.update(group.id, { tariffId: tariffId || '' }) });
  });
  app.post('/api/payments/groups/bulk-tariff', requireAuth, writeGuard, (req, res) => {
    const { tariffId, groupIds } = req.body || {};
    if (tariffId && !tariffs.get(tariffId)) return res.status(400).json({ error: 'That tariff does not exist' });
    if (!Array.isArray(groupIds) || !groupIds.length) return res.status(400).json({ error: 'Pick at least one group' });
    let n = 0;
    for (const id of groupIds) {
      if (groups.get(id) && canManageGroup(req, id)) {
        groups.update(id, { tariffId: tariffId || '' });
        n++;
      }
    }
    res.json({ updated: n });
  });

  // ----- group calendar: lesson days per month -----

  // ----- public holidays (Uzbekistan) -----
  const holidayReader = (req) => perm(req) || hasPermission(req.auth.role, 'students') || hasPermission(req.auth.role, 'groups');
  app.get('/api/payments/holidays', requireAuth, (req, res, next) => (holidayReader(req) ? next() : deny(res)), (req, res) => {
    const year = Number(req.query.year) || Number(todayIso().slice(0, 4));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return res.status(400).json({ error: 'year must be between 2000 and 2100' });
    res.json({ year, items: holidaysOfYear(year), overrides: getOverrides() });
  });
  app.put('/api/payments/holidays', requireAuth, writeGuard, (req, res) => {
    const v = validateOverrides(req.body?.overrides);
    if (v.error) return res.status(400).json({ error: v.error });
    saveOverrides(v.overrides);
    const year = Number(req.body?.year) || Number(todayIso().slice(0, 4));
    res.json({ year, items: holidaysOfYear(year), overrides: getOverrides() });
  });

  function calendarOf(group, month) {
    const { days, source } = lessonDays(group, month);
    return { month, days, source, scheduleDays: [...groupWeekdays(group)], usualDays: groupWeekdays(group).size ? scheduleDays(group, month) : [], candidateDays: groupWeekdays(group).size ? candidateDays(group, month) : [], holidays: Object.fromEntries(monthDates(month).filter(isHoliday).map((d) => [d, holidayName(d)])), cap: monthLessonCap(group) };
  }
  app.get('/api/payments/groups/:id/calendar', requireAuth, readGuard, (req, res) => {
    const group = groups.get(req.params.id);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    const month = ISO_MONTH.test(req.query.month || '') ? req.query.month : monthOf(todayIso());
    res.json(calendarOf(group, month));
  });
  app.put('/api/payments/groups/:id/calendar', requireAuth, writeGuard, (req, res) => {
    const group = groups.get(req.params.id);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const { month, days } = req.body || {};
    if (!ISO_MONTH.test(month || '')) return res.status(400).json({ error: 'month must look like 2026-11' });
    if (!Array.isArray(days) || days.length > 31) return res.status(400).json({ error: 'days must be a list of dates' });
    const unique = [...new Set(days)];
    const cap = monthLessonCap(group);
    if (unique.length > cap) return res.status(400).json({ error: `This group's plan counts at most ${cap} lesson days a month` });
    if (unique.some((d) => !validDate(d) || monthOf(d) !== month)) return res.status(400).json({ error: `Every day must be a valid date inside ${month}` });
    const calendar = { ...(group.calendar || {}), [month]: unique.sort() };
    groups.update(group.id, { calendar });
    res.json(calendarOf(groups.get(group.id), month));
  });
  // Forgets the marked days, so the month follows the weekly schedule again.
  app.delete('/api/payments/groups/:id/calendar/:month', requireAuth, writeGuard, (req, res) => {
    const group = groups.get(req.params.id);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (!ISO_MONTH.test(req.params.month)) return res.status(400).json({ error: 'month must look like 2026-11' });
    const calendar = { ...(group.calendar || {}) };
    delete calendar[req.params.month];
    groups.update(group.id, { calendar });
    res.json(calendarOf(groups.get(group.id), req.params.month));
  });

  // ----- overview: everything the Students table needs in one call -----
  app.get('/api/payments/overview', requireAuth, readGuard, (req, res) => {
    const ctx = context();
    const roster = visibleStudents(req);
    const accounts = {};
    for (const s of roster) accounts[s.id] = { ...computeAccount(s, ctx), lastReceiptUrl: lastReceipt(s.id) };
    const month = ISO_MONTH.test(req.query.month || '') ? req.query.month : monthOf(ctx.today);
    const calendars = {};
    const offGroups = inactiveGroupIds();
    for (const g of groups.list()) if (!offGroups.has(g.id)) calendars[g.id] = calendarOf(g, month);
    // Probniy money that is already settled: kept when the trial stopped, or taken
    // off the group fee when the student continued.
    const trial = { kept: {}, keptCount: 0, credited: {}, creditedCount: 0 };
    for (const s of students.list()) {
      if (offGroups.has(s.groupId) || !canManageGroup(req, s.groupId)) continue;
      if (isArchived(s) && s.trialKept?.amount > 0) {
        trial.kept[s.trialKept.currency] = (trial.kept[s.trialKept.currency] || 0) + s.trialKept.amount; trial.keptCount += 1;
      }
      if (!isArchived(s) && s.trialCredit?.amount > 0) {
        trial.credited[s.trialCredit.currency] = (trial.credited[s.trialCredit.currency] || 0) + s.trialCredit.amount; trial.creditedCount += 1;
      }
    }
    res.json({ settings: paymentSettings(), today: ctx.today, month, accounts, calendars, trial });
  });


  // ----- probniy: continue (the trial money is credited to the group fee) -----
  function trialStudent(req, res) {
    const student = students.get(req.params.id);
    if (!student || isArchived(student)) { res.status(404).json({ error: 'Student not found' }); return null; }
    if (!canManageGroup(req, student.groupId)) { res.status(403).json({ error: 'You are not assigned to this group' }); return null; }
    if (!student.isTrial) { res.status(409).json({ error: 'This student is not on probniy' }); return null; }
    return student;
  }
  function continueSummary(c) {
    return {
      trialPaid: c.paid.amount, currency: c.paid.currency, payments: c.paid.rows.length,
      price: c.acc.price ?? null, discount: c.acc.discount || 0, tuition: c.acc.tuition ?? null,
      lessonsCovered: c.plan?.lessons ?? 0, paidUntil: c.after.dueDate, creditLeft: c.after.credit || 0,
      owedAfter: c.acc.owed ?? 0, status: c.acc.status, reason: c.acc.reason || '',
    };
  }
  app.get('/api/payments/students/:id/continue-preview', requireAuth, writeGuard, (req, res) => {
    const student = trialStudent(req, res); if (!student) return;
    res.json(continueSummary(continuePlan(student, context())));
  });
  app.post('/api/payments/students/:id/continue', requireAuth, writeGuard, async (req, res) => {
    const student = trialStudent(req, res); if (!student) return;
    const ctx = context();
    const c = continuePlan(student, ctx);
    const previousAccessStatus = student.telegramAccessStatus;
    const updated = students.update(student.id, {
      isTrial: false, dueDate: c.after.dueDate, credit: c.after.credit || 0,
      paymentStatus: (c.acc.owed || 0) > 0 ? 'pending' : 'paid',
      trialCredit: { amount: c.paid.amount, currency: c.paid.currency, at: ctx.today, lessons: c.plan?.lessons ?? 0 },
      trialKept: null,
    });
    for (const t of c.paid.rows) cashTx.update(t.id, { trialCreditedAt: ctx.today });
    console.log(`[payments] ${actorName(req)} moved student ${student.id} from probniy to the group; ${c.paid.amount} ${c.paid.currency} credited to the fee`);
    try { await onDueDateChanged?.(updated, previousAccessStatus); } catch (err) { console.error('Telegram reactivation failed:', err.message); }
    res.json({ ...continueSummary(c), account: computeAccount(updated, ctx) });
  });

  // ----- paying -----
  function paymentBlock(student, ctx) {
    const acc = computeAccount(student, ctx);
    if (acc.status === 'break') return { acc, error: 'This student is on a break. Set them back to Learning before taking a payment.', reason: 'break' };
    if (acc.status === 'undetermined') return { acc, error: 'The account is not known yet (set the group tariff, the payment date and the lesson days first).', reason: acc.reason };
    if (acc.tuition === 0) return { acc, error: 'Nothing to pay: the monthly amount is 0 for this student.' };
    return { acc };
  }
  app.post('/api/payments/preview', requireAuth, writeGuard, (req, res) => {
    const student = students.get(req.body?.studentId);
    if (!student || !visibleStudents(req).some((s) => s.id === student.id)) return res.status(404).json({ error: 'Student not found' });
    const amount = Number(req.body?.amount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_MONEY) return res.status(400).json({ error: 'Amount must be a whole number greater than 0' });
    const ctx = context();
    const block = paymentBlock(student, ctx);
    if (block.error) return res.status(409).json({ error: block.error, reason: block.reason });
    const plan = planPayment(student, amount, ctx);
    if (!plan) return res.status(409).json({ error: 'This payment cannot be calculated yet.' });
    res.json({ ...plan, dueBefore: student.dueDate });
  });

  app.get('/api/payments/students/:id/transactions', requireAuth, readGuard, (req, res) => {
    if (!visibleStudents(req).some((s) => s.id === req.params.id)) return res.status(404).json({ error: 'Student not found' });
    const items = cashTx.list().filter((t) => t.studentId === req.params.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
    const latest = items.find((t) => !t.voidedAt);
    res.json({ items: items.map((t) => ({ ...t, canVoid: latest?.id === t.id })) });
  });

  app.post('/api/payments/transactions', requireAuth, writeGuard, async (req, res) => {
    const { studentId, amount, method, receiptUrl, note, idempotencyKey, account, parts: rawParts } = req.body || {};
    const key = String(idempotencyKey || '').trim();
    if (!key || key.length > 100) return res.status(400).json({ error: 'idempotencyKey is required' });
    // A repeated request (double click, retry) returns the first entry
    // instead of taking the money twice.
    const prior = cashTx.list().find((t) => t.idempotencyKey === key);
    if (prior) return res.status(200).json({ item: prior, duplicate: true });

    const student = students.get(studentId);
    if (!student || isArchived(student)) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const sum = Number(amount);
    if (!Number.isSafeInteger(sum) || sum < 1 || sum > MAX_MONEY) return res.status(400).json({ error: 'Amount must be a whole number greater than 0' });
    const how = method || 'cash';
    if (!METHODS.includes(how)) return res.status(400).json({ error: `method must be one of: ${METHODS.join(', ')}` });
    // Which cash the money went into: cash, card or terminal. Not said: worked out from the method.
    if (account !== undefined && account !== '' && !CASH_ACCOUNTS.includes(account)) return res.status(400).json({ error: `account must be one of: ${CASH_ACCOUNTS.join(', ')}` });
    let cashAccount = CASH_ACCOUNTS.includes(account) ? account : how === 'transfer' ? 'card' : how === 'card' ? 'terminal' : 'cash';
    // One payment split between cashes (cash + card, ...): every part names its cash, the parts add up to the amount.
    let parts = null;
    if (rawParts !== undefined && rawParts !== null) {
      const list = Array.isArray(rawParts) ? rawParts.map((x) => ({ account: x?.account, amount: Number(x?.amount) })) : [];
      if (list.length < 2 || list.length > CASH_ACCOUNTS.length || new Set(list.map((x) => x.account)).size !== list.length || list.some((x) => !CASH_ACCOUNTS.includes(x.account) || !Number.isSafeInteger(x.amount) || x.amount < 1)) {
        return res.status(400).json({ error: 'Split the payment between 2 or 3 different cashes, each part a whole number greater than 0' });
      }
      if (list.reduce((n, x) => n + x.amount, 0) !== sum) return res.status(400).json({ error: 'The parts must add up to the payment amount' });
      parts = list; cashAccount = list[0].account;
    }
    if (how === 'split' && !parts) return res.status(400).json({ error: 'A split payment needs its parts' });
    const url = String(receiptUrl || '').trim();
    if (url ? !isHttpUrl(url) : paymentSettings().requireReceipt) return res.status(400).json({ error: url ? 'Enter a valid receipt link' : 'A receipt link is required' });

    const ctx = context();
    const block = paymentBlock(student, ctx);
    if (block.error) return res.status(409).json({ error: block.error, reason: block.reason });
    const plan = planPayment(student, sum, ctx);
    if (!plan) return res.status(409).json({ error: 'This payment cannot be calculated yet.' });

    const row = cashTx.create({
      studentId: student.id, studentName: student.name, groupId: student.groupId,
      amount: sum, currency: block.acc.currency, method: parts ? 'split' : how, account: cashAccount, ...(parts ? { parts } : {}), receiptUrl: url,
      note: String(note || '').trim().slice(0, 300),
      actorId: req.auth.sub, actorName: actorName(req), idempotencyKey: key, createdDate: ctx.today,
      lessons: plan.lessons, dueBefore: student.dueDate, dueAfter: plan.newDue,
      creditBefore: student.credit || 0, creditAfter: plan.credit, statusBefore: student.paymentStatus || 'pending',
    });
    const previousAccessStatus = student.telegramAccessStatus;
    let updated;
    try {
      // The payment moves the deadline; the original status follows.
      const probe = { ...student, dueDate: plan.newDue, credit: plan.credit };
      const after = computeAccount(probe, ctx);
      updated = students.update(student.id, { dueDate: plan.newDue, credit: plan.credit, paymentStatus: after.owed > 0 ? 'pending' : 'paid' });
    } catch (err) {
      cashTx.remove(row.id);
      throw err;
    }
    console.log(`[payments] ${row.actorName} recorded ${row.amount} ${row.currency} for student ${student.id}: ${row.lessons} lesson(s), due ${row.dueBefore} -> ${row.dueAfter}`);
    // Same as an admin pushing the date forward by hand: group access returns.
    try {
      await onDueDateChanged?.(updated, previousAccessStatus);
    } catch (err) {
      console.error('Telegram reactivation failed:', err.message);
    }
    res.status(201).json({ item: row, account: computeAccount(updated, ctx) });
  });

  // Only the student's newest entry can be voided, and only while nothing
  // else has moved their date since; that puts the deadline back exactly.
  app.post('/api/payments/transactions/:id/void', requireAuth, writeGuard, (req, res) => {
    const tx = cashTx.get(req.params.id);
    if (!tx) return res.status(404).json({ error: 'Entry not found' });
    const student = students.get(tx.studentId);
    if (!student) return res.status(409).json({ error: 'The student no longer exists.' });
    if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (tx.voidedAt) return res.status(409).json({ error: 'This entry is already voided' });
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) return res.status(400).json({ error: 'Say why it is voided (at least 3 characters)' });
    const latest = cashTx.list().filter((t) => t.studentId === tx.studentId && !t.voidedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (latest?.id !== tx.id) return res.status(409).json({ error: 'Only the most recent payment of a student can be voided.' });
    if (student.dueDate !== tx.dueAfter || (student.credit || 0) !== tx.creditAfter) {
      return res.status(409).json({ error: 'The payment date was changed after this payment, so it cannot be voided automatically.' });
    }
    students.update(student.id, { dueDate: tx.dueBefore, credit: tx.creditBefore, paymentStatus: tx.statusBefore || 'pending' });
    const row = cashTx.update(tx.id, { voidedAt: new Date().toISOString(), voidedBy: req.auth.sub, voidedByName: actorName(req), voidReason: reason.slice(0, 300) });
    console.log(`[payments] ${row.voidedByName} voided entry ${tx.id}`);
    res.json({ item: row });
  });
}
