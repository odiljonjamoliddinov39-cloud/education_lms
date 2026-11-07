import { createCollection } from './collection.js';
import { getSetting, setSetting } from './settings.js';
import { requireAuth } from './auth.js';
import { hasPermission } from './roles.js';
import { findById } from './store.js';
import { groups, students } from './entities.js';

// Payments & cash: tariffs, per-group lesson calendar, a cash ledger and a
// balance computed from them. It sits *next to* the original student
// fields (paymentStatus / amountDue / dueDate) and never rewrites them —
// the "payment mode" setting only chooses which of the two the dashboard
// shows, so the old accounting stays available and untouched.

const tariffs = createCollection('tariffs');
const holidays = createCollection('paymentHolidays');
const cashTx = createCollection('cashTransactions');

const CURRENCIES = ['UZS', 'USD', 'RUB'];
const METHODS = ['cash', 'card', 'transfer', 'other'];
const MODES = ['legacy', 'new'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_MONEY = 1_000_000_000;
const MAX_MONTHS = 60;
const DAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// ---------- dates (the academy runs on Tashkent time, UTC+5) ----------
export function todayIso(now = Date.now()) {
  return new Date(now + 5 * 3600 * 1000).toISOString().slice(0, 10);
}
const monthOf = (date) => date.slice(0, 7);
function monthIndex(month) {
  const [y, m] = month.split('-').map(Number);
  return y * 12 + m - 1;
}
function monthFromIndex(i) {
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}
export function monthDates(month) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

// ---------- pure accounting ----------

// Weekdays a group meets on, taken from the sessions it already has.
export function groupWeekdays(group) {
  const set = new Set();
  for (const s of group?.sessions || []) {
    const days = Array.isArray(s.days) ? s.days : s.day ? [s.day] : [];
    for (const d of days) if (DAY_INDEX[d] !== undefined) set.add(DAY_INDEX[d]);
  }
  return set;
}

export function lessonDates(month, weekdays, off) {
  return monthDates(month).filter((d) => weekdays.has(weekdayOf(d)) && !off.has(d));
}

// A tariff keeps its price history so raising a price from some month on
// doesn't silently re-price months that were already charged.
export function priceFor(tariff, month) {
  const history = (tariff.priceHistory || []).slice().sort((a, b) => a.from.localeCompare(b.from));
  let price = tariff.price;
  if (history.length) {
    price = history[0].price;
    for (const h of history) if (h.from <= month) price = h.price;
  }
  return price;
}

export function monthCharge({ price, discount, month, weekdays, off, startedOn, endedOn }) {
  if (startedOn && month < monthOf(startedOn)) return { charge: 0, lessons: 0, total: 0 };
  if (endedOn && month > monthOf(endedOn)) return { charge: 0, lessons: 0, total: 0 };
  const all = lessonDates(month, weekdays, off);
  const net = Math.max(0, price - Math.min(Math.max(0, discount || 0), price));
  if (all.length === 0) return { charge: 0, lessons: 0, total: 0 };
  // The start day itself isn't billed; the end day is (it's already covered).
  const counted = all.filter((d) => (!startedOn || d > startedOn) && (!endedOn || d <= endedOn));
  const charge = counted.length === all.length ? net : Math.round((net * counted.length) / all.length);
  return { charge, lessons: counted.length, total: all.length };
}

function offDatesFor(groupId, allHolidays) {
  return new Set(allHolidays.filter((h) => !h.groupId || h.groupId === groupId).map((h) => h.date));
}

export function ledgerStart() {
  let start = getSetting('paymentLedgerStart');
  if (!start || !ISO_MONTH.test(start)) {
    // Fixed the first time anyone looks: charging the months before the
    // system began tracking would invent a debt nobody ever agreed to.
    start = monthOf(todayIso());
    setSetting('paymentLedgerStart', start);
  }
  return start;
}

// Computes what a student owes. Payments are applied to the oldest charge
// first, so "previous debt" isn't hidden by money paid toward this month.
export function computeBalance(student, ctx) {
  const { today, ledger, allHolidays, txs } = ctx;
  const group = ctx.groupsById.get(student.groupId);
  const tariff = ctx.tariffsById.get(student.tariffId || group?.tariffId);
  const month = monthOf(today);
  const base = { studentId: student.id, groupId: student.groupId, month };
  if (!group) return { ...base, status: 'undetermined', reason: 'no_group' };
  if (!tariff) return { ...base, status: 'undetermined', reason: 'no_tariff' };
  const weekdays = groupWeekdays(group);
  if (weekdays.size === 0) return { ...base, status: 'undetermined', reason: 'no_schedule', currency: tariff.currency };

  const off = offDatesFor(group.id, allHolidays);
  const startMonth = student.startedOn && ISO_DATE.test(student.startedOn) ? monthOf(student.startedOn) : null;
  const first = startMonth && startMonth > ledger ? startMonth : ledger;
  const endedOn = student.endedOn && ISO_DATE.test(student.endedOn) ? student.endedOn : null;
  const startedOn = startMonth ? student.startedOn : null;
  const from = monthIndex(first);
  const to = Math.min(monthIndex(month), from + MAX_MONTHS - 1);

  const months = [];
  for (let i = from; i <= to; i++) {
    const m = monthFromIndex(i);
    const discount = student.discount && (!student.discountUntil || m <= student.discountUntil) ? student.discount : 0;
    const c = monthCharge({ price: priceFor(tariff, m), discount, month: m, weekdays, off, startedOn, endedOn });
    months.push({ month: m, ...c });
  }
  const charged = months.reduce((s, m) => s + m.charge, 0);
  const chargedBefore = months.filter((m) => m.month < month).reduce((s, m) => s + m.charge, 0);
  const paid = txs.filter((t) => t.studentId === student.id && !t.voidedAt).reduce((s, t) => s + t.amount, 0);

  const previousDebt = Math.max(0, chargedBefore - paid);
  const currentDue = Math.max(0, charged - chargedBefore - Math.max(0, paid - chargedBefore));
  const advance = Math.max(0, paid - charged);
  const status = previousDebt > 0 ? 'debt' : currentDue > 0 ? 'due' : advance > 0 ? 'advance' : 'paid';
  return {
    ...base, status, currency: tariff.currency, tariffId: tariff.id, tariffName: tariff.name,
    charged, paid, previousDebt, currentDue, advance, owed: previousDebt + currentDue,
    lessonsThisMonth: months.find((m) => m.month === month)?.lessons ?? 0,
    months,
  };
}

function context() {
  return {
    today: todayIso(),
    ledger: ledgerStart(),
    allHolidays: holidays.list(),
    txs: cashTx.list(),
    groupsById: new Map(groups.list().map((g) => [g.id, g])),
    tariffsById: new Map(tariffs.list().map((t) => [t.id, t])),
  };
}

// ---------- settings ----------
export function paymentSettings() {
  const mode = getSetting('paymentMode');
  return {
    mode: MODES.includes(mode) ? mode : 'legacy',
    requireReceipt: getSetting('paymentRequireReceipt') !== false,
    allowUnpriced: getSetting('paymentAllowUnpriced') === true,
    ledgerStart: ledgerStart(),
  };
}

function isHttpUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

export function balanceFor(student) {
  const { months, ...rest } = computeBalance(student, context());
  return rest;
}

const slim = (b) => {
  const { months, ...rest } = b;
  return rest;
};

export function registerPaymentRoutes(app, { isScopedToOwnGroups, assignedGroupIds, canManageGroup }) {
  const perm = (req) => hasPermission(req.auth.role, 'payments');
  // Reading tariffs/settings is also needed by people who work the students
  // table; everything that changes money or rules is 'payments' only.
  const canRead = (req) => perm(req) || hasPermission(req.auth.role, 'students');
  const deny = (res) => res.status(403).json({ error: 'You do not have permission to do that' });
  const readGuard = (req, res, next) => (canRead(req) ? next() : deny(res));
  const writeGuard = (req, res, next) => (perm(req) ? next() : deny(res));

  function visibleStudents(req) {
    let roster = students.list();
    if (isScopedToOwnGroups(req.auth)) {
      const allowed = new Set(assignedGroupIds(req.auth.sub));
      roster = roster.filter((s) => allowed.has(s.groupId));
    }
    return roster;
  }
  const actorName = (req) => findById(req.auth.sub)?.name || '';

  // ----- settings -----
  app.get('/api/payments/settings', requireAuth, readGuard, (_req, res) => res.json(paymentSettings()));
  app.put('/api/payments/settings', requireAuth, writeGuard, (req, res) => {
    const { mode, requireReceipt, allowUnpriced, ledgerStart: start } = req.body || {};
    if (mode !== undefined) {
      if (!MODES.includes(mode)) return res.status(400).json({ error: `mode must be one of: ${MODES.join(', ')}` });
      setSetting('paymentMode', mode);
    }
    if (requireReceipt !== undefined) setSetting('paymentRequireReceipt', Boolean(requireReceipt));
    if (allowUnpriced !== undefined) setSetting('paymentAllowUnpriced', Boolean(allowUnpriced));
    if (start !== undefined) {
      if (!ISO_MONTH.test(start)) return res.status(400).json({ error: 'ledgerStart must look like 2026-11' });
      setSetting('paymentLedgerStart', start);
    }
    res.json(paymentSettings());
  });

  // ----- tariffs -----
  app.get('/api/payments/tariffs', requireAuth, readGuard, (_req, res) => {
    const used = (id) => groups.list().filter((g) => g.tariffId === id).length + students.list().filter((s) => s.tariffId === id).length;
    res.json({ items: tariffs.list().map((t) => ({ ...t, usedBy: used(t.id) })) });
  });
  function validTariff(body, existing) {
    const name = body.name !== undefined ? String(body.name).trim() : existing?.name;
    if (!name || name.length > 80) return { error: 'Tariff name is required (max 80 characters)' };
    if (tariffs.list().some((t) => t.id !== existing?.id && t.name.toLowerCase() === name.toLowerCase())) {
      return { error: 'A tariff with this name already exists' };
    }
    const price = body.price !== undefined ? Number(body.price) : existing?.price;
    if (!Number.isSafeInteger(price) || price < 0 || price > MAX_MONEY) return { error: 'Price must be a whole number between 0 and 1,000,000,000' };
    const currency = body.currency || existing?.currency || 'UZS';
    if (!CURRENCIES.includes(currency)) return { error: `currency must be one of: ${CURRENCIES.join(', ')}` };
    return { name, price, currency };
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
    const patch = { name: v.name, currency: v.currency };
    if (v.price !== existing.price) {
      // A price change always says from which month it counts, defaulting
      // to the current one, so earlier months keep the price they had.
      const from = body.effectiveFrom || monthOf(todayIso());
      if (!ISO_MONTH.test(from)) return res.status(400).json({ error: 'effectiveFrom must look like 2026-11' });
      const history = (existing.priceHistory?.length ? existing.priceHistory : [{ from: '0000-01', price: existing.price }])
        .filter((h) => h.from !== from);
      history.push({ from, price: v.price });
      patch.priceHistory = history.sort((a, b) => a.from.localeCompare(b.from));
      patch.price = v.price;
    }
    res.json({ item: tariffs.update(existing.id, patch) });
  });
  app.delete('/api/payments/tariffs/:id', requireAuth, writeGuard, (req, res) => {
    const t = tariffs.get(req.params.id);
    if (!t) return res.status(404).json({ error: 'Tariff not found' });
    const n = groups.list().filter((g) => g.tariffId === t.id).length + students.list().filter((s) => s.tariffId === t.id).length;
    if (n > 0) return res.status(409).json({ error: `This tariff is used by ${n} group(s)/student(s). Move them to another tariff first.` });
    tariffs.remove(t.id);
    res.status(204).end();
  });

  // ----- holidays / days off (whole academy, or one group) -----
  app.get('/api/payments/holidays', requireAuth, readGuard, (_req, res) => {
    res.json({ items: holidays.list().sort((a, b) => a.date.localeCompare(b.date)) });
  });
  app.post('/api/payments/holidays', requireAuth, writeGuard, (req, res) => {
    const { date, name, groupId } = req.body || {};
    if (!ISO_DATE.test(date || '') || Number.isNaN(Date.parse(date))) return res.status(400).json({ error: 'Pick a valid date' });
    if (groupId && !groups.get(groupId)) return res.status(400).json({ error: 'That group does not exist' });
    const dup = holidays.list().some((h) => h.date === date && (h.groupId || '') === (groupId || ''));
    if (dup) return res.status(409).json({ error: 'That day is already marked off' });
    res.status(201).json({ item: holidays.create({ date, name: String(name || '').trim().slice(0, 80), groupId: groupId || null }) });
  });
  app.delete('/api/payments/holidays/:id', requireAuth, writeGuard, (req, res) => {
    if (!holidays.remove(req.params.id)) return res.status(404).json({ error: 'Not found' });
    res.status(204).end();
  });

  // ----- billing setup on groups and students -----
  app.patch('/api/payments/groups/:id', requireAuth, writeGuard, (req, res) => {
    const group = groups.get(req.params.id);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const { tariffId } = req.body || {};
    if (tariffId && !tariffs.get(tariffId)) return res.status(400).json({ error: 'That tariff does not exist' });
    res.json({ item: groups.update(group.id, { tariffId: tariffId || '' }) });
  });
  // One call to put many groups on one tariff — the first-time setup of a
  // whole academy shouldn't be 29 separate edits.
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
  app.patch('/api/payments/students/:id', requireAuth, writeGuard, (req, res) => {
    const s = students.get(req.params.id);
    if (!s) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, s.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const body = req.body || {};
    const patch = {};
    if (body.tariffId !== undefined) {
      if (body.tariffId && !tariffs.get(body.tariffId)) return res.status(400).json({ error: 'That tariff does not exist' });
      patch.tariffId = body.tariffId || '';
    }
    for (const f of ['startedOn', 'endedOn']) {
      if (body[f] === undefined) continue;
      if (body[f] && (!ISO_DATE.test(body[f]) || Number.isNaN(Date.parse(body[f])))) return res.status(400).json({ error: `${f} must be a valid date` });
      patch[f] = body[f] || '';
    }
    if (body.discountUntil !== undefined) {
      if (body.discountUntil && !ISO_MONTH.test(body.discountUntil)) return res.status(400).json({ error: 'discountUntil must look like 2026-11' });
      patch.discountUntil = body.discountUntil || '';
    }
    const next = { ...s, ...patch };
    if (next.startedOn && next.endedOn && next.endedOn < next.startedOn) return res.status(400).json({ error: 'The end date is before the start date' });
    students.update(s.id, patch);
    res.json({ ok: true });
  });

  // ----- balances -----
  app.get('/api/payments/balances', requireAuth, readGuard, (req, res) => {
    const ctx = context();
    res.json({ month: monthOf(ctx.today), today: ctx.today, items: visibleStudents(req).map((s) => slim(computeBalance(s, ctx))) });
  });
  app.get('/api/payments/students/:id', requireAuth, readGuard, (req, res) => {
    const s = students.get(req.params.id);
    if (!s || !visibleStudents(req).some((v) => v.id === s.id)) return res.status(404).json({ error: 'Student not found' });
    const ctx = context();
    res.json({
      balance: computeBalance(s, ctx),
      transactions: ctx.txs.filter((t) => t.studentId === s.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  // ----- cash ledger -----
  app.get('/api/payments/transactions', requireAuth, readGuard, (req, res) => {
    const { month, groupId, studentId } = req.query;
    const roster = new Map(visibleStudents(req).map((s) => [s.id, s]));
    // Entries of a student who was later deleted stay visible to the people
    // who see everything — money records must not vanish with a roster row.
    const everything = !isScopedToOwnGroups(req.auth);
    let items = cashTx.list().filter((t) => roster.has(t.studentId) || (everything && !students.get(t.studentId)));
    if (month) items = items.filter((t) => t.createdDate?.startsWith(month));
    if (studentId) items = items.filter((t) => t.studentId === studentId);
    if (groupId) items = items.filter((t) => roster.get(t.studentId)?.groupId === groupId);
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items: items.slice(0, 1000).map((t) => ({ ...t, studentName: roster.get(t.studentId)?.name || t.studentName || '', removed: !roster.has(t.studentId), groupId: roster.get(t.studentId)?.groupId })) });
  });

  app.post('/api/payments/transactions', requireAuth, writeGuard, (req, res) => {
    const { studentId, amount, method, receiptUrl, billingMonth, note, idempotencyKey } = req.body || {};
    const key = String(idempotencyKey || '').trim();
    if (!key || key.length > 100) return res.status(400).json({ error: 'idempotencyKey is required' });
    // A repeated request (double click, retry after a dropped connection)
    // returns the original record instead of taking the money twice.
    const prior = cashTx.list().find((t) => t.idempotencyKey === key);
    if (prior) return res.status(200).json({ item: prior, duplicate: true });

    const student = students.get(studentId);
    if (!student) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const sum = Number(amount);
    if (!Number.isSafeInteger(sum) || sum < 1 || sum > MAX_MONEY) return res.status(400).json({ error: 'Amount must be a whole number greater than 0' });
    const how = method || 'cash';
    if (!METHODS.includes(how)) return res.status(400).json({ error: `method must be one of: ${METHODS.join(', ')}` });
    const settings = paymentSettings();
    const url = String(receiptUrl || '').trim();
    if (url ? !isHttpUrl(url) : settings.requireReceipt) {
      return res.status(400).json({ error: url ? 'Enter a valid receipt link' : 'A receipt link is required' });
    }
    if (billingMonth && !ISO_MONTH.test(billingMonth)) return res.status(400).json({ error: 'billingMonth must look like 2026-11' });

    const ctx = context();
    const bal = computeBalance(student, ctx);
    if (bal.status === 'undetermined' && !settings.allowUnpriced) {
      return res.status(409).json({ error: 'This student has no tariff or lesson schedule yet, so the balance is unknown. Set the group tariff first.', reason: bal.reason });
    }
    const row = cashTx.create({
      studentId: student.id,
      studentName: student.name,
      amount: sum,
      currency: bal.currency || student.currency || 'UZS',
      method: how,
      receiptUrl: url,
      billingMonth: billingMonth || monthOf(ctx.today),
      note: String(note || '').trim().slice(0, 300),
      actorId: req.auth.sub,
      actorName: actorName(req),
      idempotencyKey: key,
      createdDate: ctx.today,
    });
    console.log(`[payments] ${row.actorName} recorded ${row.amount} ${row.currency} (${how}) for student ${student.id}`);
    res.status(201).json({ item: row, balance: slim(computeBalance(student, { ...ctx, txs: [...ctx.txs, row] })) });
  });

  // Entries are never deleted: a mistake is voided with a reason, which
  // keeps the audit trail while taking the amount out of the balance.
  app.post('/api/payments/transactions/:id/void', requireAuth, writeGuard, (req, res) => {
    const tx = cashTx.get(req.params.id);
    if (!tx) return res.status(404).json({ error: 'Entry not found' });
    const student = students.get(tx.studentId);
    if (student && !canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (tx.voidedAt) return res.status(409).json({ error: 'This entry is already voided' });
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) return res.status(400).json({ error: 'Say why it is voided (at least 3 characters)' });
    const row = cashTx.update(tx.id, { voidedAt: new Date().toISOString(), voidedBy: req.auth.sub, voidedByName: actorName(req), voidReason: reason.slice(0, 300) });
    console.log(`[payments] ${row.voidedByName} voided entry ${tx.id}`);
    res.json({ item: row });
  });

  // ----- report -----
  app.get('/api/payments/report', requireAuth, readGuard, (req, res) => {
    const month = ISO_MONTH.test(req.query.month || '') ? req.query.month : monthOf(todayIso());
    const roster = new Map(visibleStudents(req).map((s) => [s.id, s]));
    const items = cashTx.list().filter((t) => roster.has(t.studentId) && !t.voidedAt && t.createdDate?.startsWith(month));
    const sum = (list) => list.reduce((s, t) => s + t.amount, 0);
    const by = (keyFn) => {
      const map = {};
      for (const t of items) {
        const k = keyFn(t);
        map[k] = map[k] || { total: 0, count: 0 };
        map[k].total += t.amount;
        map[k].count++;
      }
      return map;
    };
    const ctx = context();
    const debts = visibleStudents(req).map((s) => computeBalance(s, ctx));
    res.json({
      month,
      collected: sum(items),
      count: items.length,
      byMethod: by((t) => t.method),
      byDay: by((t) => t.createdDate),
      byGroup: by((t) => roster.get(t.studentId).groupId),
      debt: {
        students: debts.filter((b) => b.previousDebt > 0).length,
        total: debts.reduce((s, b) => s + (b.previousDebt || 0), 0),
        dueThisMonth: debts.reduce((s, b) => s + (b.currentDue || 0), 0),
        undetermined: debts.filter((b) => b.status === 'undetermined').length,
      },
    });
  });
}
