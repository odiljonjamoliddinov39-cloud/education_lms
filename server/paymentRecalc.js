import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createCollection, DATA_DIR } from './collection.js';
import { getSetting, setSetting } from './settings.js';
import { groups, students, isArchived } from './entities.js';
import { planPayment, computeAccount, todayIso } from './payments.js';

// One-time recalculation of the payments that were recorded before "a plan buys a fixed number of lessons".
//
// For every student whose payment history is a clean chain (each payment starts where the one before ended, and the student's date is
// where the last one ended) the payments are replayed with the current rules: the same amounts, the same starting date, but
// lessons = amount / plan price x plan lessons, counted along the group's lesson days.
//
//   * Safe by construction: a student whose date was changed by hand, moved by a cancelled or moved lesson, or who came through the
//     probniy trial credit is left alone and listed in the report.
//   * A paid-until date is never moved EARLIER here (nobody who paid in good faith should be warned or removed by the Telegram bot
//     because of a recalculation). Where the new rules give an earlier date, the stored date stays and the case is listed.
//   * The files are copied to DATA_DIR/backups first, and every changed payment keeps its old numbers in `legacy`.
//   * It runs once on start-up (setting migrationFixedLessons) and writes its report to the setting migrationFixedLessonsReport.

const FLAG = 'migrationFixedLessons';
const REPORT = 'migrationFixedLessonsReport';
const cashTx = createCollection('cashTransactions');
const tariffs = createCollection('tariffs');

export function recalcPayments({ dryRun = false } = {}) {
  const ctx = { today: todayIso(), groupsById: new Map(groups.list().map((g) => [g.id, g])), tariffsById: new Map(tariffs.list().map((t) => [t.id, t])) };
  const all = cashTx.list();
  const byStudent = new Map();
  for (const t of all) {
    if (t.voidedAt || !t.dueAfter || !t.studentId) continue;
    if (!byStudent.has(t.studentId)) byStudent.set(t.studentId, []);
    byStudent.get(t.studentId).push(t);
  }
  const report = { ranAt: new Date().toISOString(), dryRun, students: 0, changed: [], laterDate: 0, sameDate: 0, skipped: [], keptEarlier: [] };
  const updates = []; // { student, txs: [{id, patch}], dueDate, credit }
  for (const [studentId, list] of byStudent) {
    const s = students.get(studentId);
    if (!s || isArchived(s)) continue;
    report.students += 1;
    const txs = list.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    const skip = (why) => report.skipped.push({ studentId, name: s.name, why });
    if (s.isTrial || s.trialCredit || txs.some((t) => t.trialCreditedAt)) { skip('probniy trial credit'); continue; }
    if (!ctx.groupsById.get(s.groupId)?.tariffId) { skip('the group has no tariff'); continue; }
    let chained = true;
    for (let i = 1; i < txs.length; i++) if (txs[i].dueBefore !== txs[i - 1].dueAfter) chained = false;
    if (!chained) { skip('the date was changed by hand between payments'); continue; }
    if (s.dueDate !== txs[txs.length - 1].dueAfter) { skip('the date was changed after the last payment (a moved or cancelled lesson, or by hand)'); continue; }

    // replay
    let due = txs[0].dueBefore; let credit = txs[0].creditBefore || 0;
    const patches = [];
    let ok = true;
    for (const t of txs) {
      const plan = planPayment({ ...s, dueDate: due, credit, isTrial: false }, t.amount, ctx);
      if (!plan) { ok = false; break; }
      patches.push({ id: t.id, old: t, patch: { lessons: plan.lessons, dueBefore: due, dueAfter: plan.newDue, creditBefore: credit, creditAfter: plan.credit } });
      due = plan.newDue; credit = plan.credit;
    }
    if (!ok) { skip('a payment cannot be calculated with the current setup'); continue; }
    const last = patches[patches.length - 1].patch;
    const oldDue = s.dueDate;
    if (last.dueAfter === oldDue && patches.every((p) => p.patch.lessons === p.old.lessons)) { report.sameDate += 1; continue; }
    if (last.dueAfter < oldDue) {
      // never earlier: keep the stored date, only the lesson counts of the history change
      report.keptEarlier.push({ studentId, name: s.name, storedDue: oldDue, recalculatedDue: last.dueAfter });
      continue;
    }
    report.changed.push({ studentId, name: s.name, from: oldDue, to: last.dueAfter, lessonsBefore: txs.map((t) => t.lessons), lessonsAfter: patches.map((p) => p.patch.lessons) });
    if (last.dueAfter > oldDue) report.laterDate += 1;
    updates.push({ student: s, patches, dueDate: last.dueAfter, credit: last.creditAfter });
  }
  if (!dryRun && updates.length) {
    const dir = path.join(DATA_DIR, 'backups', `pre-fixed-lessons-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    mkdirSync(dir, { recursive: true });
    for (const f of ['students.json', 'cashTransactions.json']) { const src = path.join(DATA_DIR, f); if (existsSync(src)) copyFileSync(src, path.join(dir, f)); }
    report.backup = dir;
    for (const u of updates) {
      for (const p of u.patches) cashTx.update(p.id, { ...p.patch, legacy: p.old.legacy || { lessons: p.old.lessons, dueBefore: p.old.dueBefore, dueAfter: p.old.dueAfter, creditBefore: p.old.creditBefore, creditAfter: p.old.creditAfter } });
      const probe = { ...u.student, dueDate: u.dueDate, credit: u.credit };
      const acc = computeAccount(probe, { ...ctx, today: todayIso() });
      students.update(u.student.id, { dueDate: u.dueDate, credit: u.credit, paymentStatus: (acc.owed || 0) > 0 ? 'pending' : 'paid' });
    }
  }
  return report;
}

// Once, on start-up. A failure never stops the server.
export function runFixedLessonsMigrationOnce() {
  try {
    if (getSetting(FLAG)) return;
    const report = recalcPayments();
    setSetting(FLAG, new Date().toISOString());
    setSetting(REPORT, report);
    console.log(`[payments] recalculated old payments for the fixed-lessons rule: ${report.changed.length} student(s) updated, ${report.sameDate} already right, ${report.keptEarlier.length} kept (new date would be earlier), ${report.skipped.length} skipped${report.backup ? `, backup in ${report.backup}` : ''}`);
  } catch (err) {
    console.error('Recalculating old payments failed:', err.message);
  }
}
export const lastRecalcReport = () => getSetting(REPORT) || null;
