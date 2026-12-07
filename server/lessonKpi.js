// Lesson-based accounting for the Finance report (the academy's 12-lesson package rules).
// Pure functions, no I/O. Ported from the academy's report prototype; the only change is that
// lessons on a student's break days are not taken from their package.
//
// RULES
//  1. A student buys a package (12 lessons at the full price). Everyone starts on another day.
//  2. A group day with attendance filled in = 1 lesson for EVERY student of the group
//     (staying in the group matters, not whether the student came).
//  3. Lessons come off the student's packages in turn (FIFO). A lesson's price = what was really
//     paid for the package (discount included) / lessons in the package.
//  4. When the package is used up and the student has not paid yet, the lesson is still taught
//     ("debt lesson"). The teacher's KPI is still earned; the price is the last package's price,
//     or the tariff price / 12 when there is none. A later payment is taken from the new package.
//  5. Probniy (trial) lessons are free: not taken from a package and no KPI.
//  6. KPI comes only from lessons that were TAUGHT. Money paid for lessons not yet taught stays
//     in the "unearned lessons" pool and is earned (and pays KPI) when the lesson is taught.
//     A debt lesson's money is recognised on the day the payment arrives.
//  7. A lesson taught by several teachers shares the KPI equally.
//  8. Loyalty bonus (switched on in a teacher's KPI settings): a student who studies a full 2
//     months with the same teacher reaches level 1; every next month +1 level, at most 5. Each level
//     adds 1% to the KPI percent. Months are calendar months from the day of the student's first
//     lesson with that teacher. A new teacher resets the level. Break days do not count.

export const PACKAGE_LESSONS = 12;
export const LOYALTY_MAX_LEVEL = 5;
export const LOYALTY_STEP_PERCENT = 1;

export function fullMonthsBetween(from, to) {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(0, months);
}

const DAY = 86400000;
const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY;
const shiftDate = (date, days) => new Date((dayNumber(date) - days) * DAY).toISOString().slice(0, 10);

function pausedDays(pauses, since, date) {
  let total = 0;
  for (const p of pauses || []) {
    const from = Math.max(dayNumber(p.from), dayNumber(since));
    const to = Math.min(dayNumber(p.to || date), dayNumber(date));
    if (to >= from) total += to - from + 1;
  }
  return total;
}

export function loyaltyFor(since, date, pauses) {
  if (!since || !date || date < since) return { monthIndex: 0, level: 0, bonusPercent: 0 };
  const studied = shiftDate(date, pausedDays(pauses, since, date));
  const monthIndex = fullMonthsBetween(since, studied) + 1;
  const level = Math.max(0, Math.min(LOYALTY_MAX_LEVEL, monthIndex - 2));
  return { monthIndex, level, bonusPercent: level * LOYALTY_STEP_PERCENT };
}

const onBreak = (student, date) => (student.pauses || []).some((p) => p.from <= date && (!p.to || date <= p.to));
export function membershipOn(student, groupId, date) {
  return (student.memberships || []).some((m) => m.groupId === groupId && m.from <= date && (!m.to || date <= m.to)) && !onBreak(student, date);
}

/**
 * students: [{id, name, level, tariff, tariffPrice, memberships, trialUntil|null, pauses}]
 * lessons:  [{id, groupId, date, status:'held', teacherIds}]
 * packages: [{id, studentId, paidAt, lessons, listPrice, paidAmount}]
 * asOf: lessons taught and payments made up to this day (inclusive) count.
 */
export function buildLedger({ students, lessons, packages, asOf }) {
  const held = lessons
    .filter((l) => l.status === 'held' && (!asOf || l.date <= asOf))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  const byStudent = new Map();
  for (const p of packages) {
    if (asOf && p.paidAt > asOf) continue;
    if (!byStudent.has(p.studentId)) byStudent.set(p.studentId, []);
    byStudent.get(p.studentId).push(p);
  }
  const result = new Map();
  for (const student of students) {
    const pkgs = (byStudent.get(student.id) || [])
      .slice().sort((a, b) => a.paidAt.localeCompare(b.paidAt) || String(a.id).localeCompare(String(b.id)))
      .map((p) => {
        const count = Number(p.lessons) || Number(student.packageLessons) || PACKAGE_LESSONS;
        return { ...p, lessons: count, lessonPrice: (Number(p.paidAmount) || 0) / count, used: 0 };
      });
    const entries = [];
    let pkgIndex = 0;
    let teacherKey = null;
    let since = null;
    for (const lesson of held) {
      if (!membershipOn(student, lesson.groupId, lesson.date)) continue;
      const teacherIds = lesson.teacherIds || [];
      const key = teacherIds.slice().sort().join('|');
      if (student.trialUntil && lesson.date <= student.trialUntil) {
        entries.push({ lessonId: lesson.id, date: lesson.date, groupId: lesson.groupId, teacherIds, kind: 'trial', price: 0, packageId: null });
        continue;
      }
      if (key !== teacherKey) { teacherKey = key; since = lesson.date; }
      while (pkgIndex < pkgs.length && pkgs[pkgIndex].used >= pkgs[pkgIndex].lessons) pkgIndex++;
      const pkg = pkgs[pkgIndex];
      if (pkg) {
        pkg.used++;
        entries.push({ lessonId: lesson.id, date: lesson.date, groupId: lesson.groupId, teacherIds, kind: 'paid',
          packageId: pkg.id, packageNo: pkgIndex + 1, lessonNo: pkg.used, price: pkg.lessonPrice, since });
      } else {
        const last = pkgs[pkgs.length - 1];
        const price = last ? last.lessonPrice : (Number(student.tariffPrice) || 0) / (Number(student.packageLessons) || PACKAGE_LESSONS);
        entries.push({ lessonId: lesson.id, date: lesson.date, groupId: lesson.groupId, teacherIds, kind: 'debt',
          packageId: null, price, since, priceKnown: price > 0 });
      }
    }
    const current = pkgs.find((p) => p.used < p.lessons) || null;
    result.set(student.id, {
      student, entries,
      packages: pkgs.map((p) => ({ ...p, remaining: p.lessons - p.used })),
      currentPackage: current ? { ...current, remaining: current.lessons - current.used } : null,
      remainingLessons: pkgs.reduce((t, p) => t + (p.lessons - p.used), 0),
      debtLessons: entries.filter((e) => e.kind === 'debt').length,
      currentTeacherSince: since,
    });
  }
  return result;
}

// Lessons in one package of the student's plan (12 unless the tariff says otherwise): a fixed amount is spread over them.
const packageSize = (student) => Number(student && student.packageLessons) || PACKAGE_LESSONS;

// The first rule (percent, or a fixed amount per student per package) that fits the student's level and tariff.
export function matchRule(rules, student) {
  return (rules || []).find((r) =>
    (!r.levels || !r.levels.length || r.levels.includes(student.level)) &&
    (!r.tariffs || !r.tariffs.length || !student.tariff || r.tariffs.includes(student.tariff)) &&
    (r.unit === 'amount' ? Number(r.amount) > 0 : Number(r.percent) > 0));
}

/** One teacher's KPI over the days `inPeriod(date)` accepts. */
export function teacherReport({ ledger, teacherId, config, inPeriod, withLines = false }) {
  const rows = [];
  const lessonIds = new Set();
  let total = 0;
  let pending = false;
  for (const { student, entries } of ledger.values()) {
    const mine = entries.filter((e) => e.teacherIds.includes(teacherId) && inPeriod(e.date));
    if (!mine.length) continue;
    const rule = matchRule(config && config.rules, student);
    let amount = 0; let paidLessons = 0; let debtLessons = 0; let trialLessons = 0; let base = 0;
    let maxBonus = 0; let minBonus = Infinity;
    const lines = [];
    for (const e of mine) {
      lessonIds.add(e.lessonId);
      if (e.kind === 'trial') { trialLessons++; continue; }
      if (e.kind === 'debt') debtLessons++; else paidLessons++;
      if (!rule) { pending = true; continue; }
      const loyalty = config.loyaltyEnabled && rule.unit !== 'amount' ? loyaltyFor(e.since, e.date, student.pauses) : { level: 0, bonusPercent: 0 };
      const percent = rule.unit === 'amount' ? null : Number(rule.percent) + loyalty.bonusPercent;
      const share = e.teacherIds.length || 1;
      // A fixed amount is what ONE student brings for the whole package (a month): each lesson earns its share of it.
      const value = rule.unit === 'amount' ? Number(rule.amount) / packageSize(student) / share : (e.price * percent) / 100 / share;
      amount += value; base += e.price / share;
      maxBonus = Math.max(maxBonus, loyalty.bonusPercent); minBonus = Math.min(minBonus, loyalty.bonusPercent);
      lines.push({ lessonId: e.lessonId, date: e.date, kind: e.kind, price: e.price, percent, bonusPercent: loyalty.bonusPercent, level: loyalty.level, share, amount: value });
    }
    const rounded = Math.round(amount);
    total += rounded;
    rows.push({
      student: { id: student.id, name: student.name, groupId: mine[0].groupId },
      lessons: paidLessons + debtLessons, paidLessons, debtLessons, trialLessons,
      basePercent: rule && rule.unit !== 'amount' ? Number(rule.percent) : null,
      fixedPerPackage: rule && rule.unit === 'amount' ? Number(rule.amount) : null,
      bonusPercent: lines.length ? maxBonus : 0, bonusVaries: lines.length ? maxBonus !== minBonus : false,
      avgPrice: lines.length ? Math.round(lines.reduce((t, l) => t + l.price, 0) / lines.length) : 0,
      base: Math.round(base), amount: rounded, ruleMissing: !rule,
      ...(withLines ? { lines } : {}),
    });
  }
  rows.sort((a, b) => a.student.name.localeCompare(b.student.name));
  return { lessonsHeld: lessonIds.size, rows, total, pending };
}

/** Unearned-lessons pool: paid but not taught, and lessons taught on credit. */
export function unearned(ledger) {
  let lessons = 0; let amount = 0; let debtLessons = 0; let debtAmount = 0;
  for (const item of ledger.values()) {
    for (const p of item.packages) { lessons += p.remaining; amount += p.remaining * p.lessonPrice; }
    for (const e of item.entries) if (e.kind === 'debt') { debtLessons++; debtAmount += e.price; }
  }
  return { lessons, amount: Math.round(amount), debtLessons, debtAmount: Math.round(debtAmount) };
}

/** Income from taught lessons over the days `inPeriod` accepts (debt lessons count when paid). */
export function earnedRevenue(ledger, inPeriod) {
  let amount = 0; let lessons = 0; let lateAmount = 0; let lateLessons = 0;
  for (const item of ledger.values()) {
    const paidAt = new Map(item.packages.map((p) => [p.id, p.paidAt]));
    for (const e of item.entries) {
      if (e.kind !== 'paid') continue;
      const pay = paidAt.get(e.packageId);
      const recognized = e.date >= pay ? e.date : pay;
      if (!inPeriod(recognized)) continue;
      amount += e.price; lessons++;
      if (!inPeriod(e.date)) { lateAmount += e.price; lateLessons++; }
    }
  }
  return { amount: Math.round(amount), lessons, lateAmount: Math.round(lateAmount), lateLessons };
}

export function studentSummary(item, date) {
  const loyalty = loyaltyFor(item.currentTeacherSince, date, item.student.pauses);
  return {
    remainingLessons: item.remainingLessons, debtLessons: item.debtLessons, currentPackage: item.currentPackage,
    packagesBought: item.packages.length, lessonsHeld: item.entries.filter((e) => e.kind !== 'trial').length,
    trialLessons: item.entries.filter((e) => e.kind === 'trial').length, loyalty, teacherSince: item.currentTeacherSince,
  };
}

// ---- assistant teacher: extra sessions on separate days, not taken from the 12-lesson package
export function declinedOn(student, date) {
  return (student.assistantDeclines || []).some(d => d.from <= date && (!d.to || date <= d.to));
}

/** O'quvchining shu sanadagi 1 dars narxi: o'sha kungacha o'tgan asosiy darsdagi narx, bo'lmasa birinchi paket, bo'lmasa tarif ÷ 12. */
export function lessonPriceOn(item, date) {
  let price = null;
  for (const e of item.entries) { if (e.kind === 'trial') continue; if (e.date > date) break; price = e.price; }
  if (price != null) return price;
  if (item.packages.length) return item.packages[0].lessonPrice;
  return (Number(item.student.tariffPrice) || 0) / (Number(item.student.packageLessons) || PACKAGE_LESSONS);
}

/** Yordamchi ustoz KPI'si. sessions — yordamchi mashg'ulotlari (barcha yordamchilarniki bo'lishi mumkin). */
export function assistantReport({ ledger, sessions, assistantId, config, inPeriod }) {
  const mode = (config && config.assistantMode) || 'all';
  const held = sessions.filter(s => s.status === 'held').sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  const rows = new Map();
  const sessionIds = new Set();
  let total = 0, pending = false;
  for (const item of ledger.values()) {
    const student = item.student;
    let key = null, since = null;
    for (const s of held) {
      if (!membershipOn(student, s.groupId, s.date)) continue;
      if (student.trialUntil && s.date <= student.trialUntil) continue;
      const declined = declinedOn(student, s.date);
      // Sodiqlik: yordamchi almashsa yoki o'quvchi rad etsa — qaytadan.
      if (declined) { key = null; since = null; }
      else if (s.assistantId !== key) { key = s.assistantId; since = s.date; }
      if (s.assistantId !== assistantId || !inPeriod(s.date)) continue;
      sessionIds.add(s.id);
      if (mode === 'accepted' && declined) continue;
      if (mode === 'present' && !(s.present || []).includes(student.id)) continue;
      const rule = matchRule(config && config.assistantRules, student);
      let row = rows.get(student.id);
      if (!row) { row = { student, sessions: 0, amount: 0, ruleMissing: !rule, lines: [] }; rows.set(student.id, row); }
      row.sessions++;
      if (!rule) { pending = true; continue; }
      const loyalty = config.assistantLoyalty && rule.unit !== 'amount' && !declined ? loyaltyFor(since, s.date, student.pauses) : { level: 0, bonusPercent: 0 };
      const price = lessonPriceOn(item, s.date);
      const percent = rule.unit === 'amount' ? null : Number(rule.percent) + loyalty.bonusPercent;
      const value = rule.unit === 'amount' ? Number(rule.amount) / packageSize(student) : price * percent / 100;
      row.amount += value;
      row.basePercent = rule.unit === 'amount' ? null : Number(rule.percent);
      row.fixedPerPackage = rule.unit === 'amount' ? Number(rule.amount) : null;
      row.lines.push({ date: s.date, price, percent, bonusPercent: loyalty.bonusPercent, amount: value });
    }
  }
  const list = [...rows.values()].map(r => ({ ...r, amount: Math.round(r.amount),
    bonusPercent: r.lines.length ? Math.max(...r.lines.map(l => l.bonusPercent)) : 0 }))
    .sort((a, b) => a.student.name.localeCompare(b.student.name));
  for (const r of list) total += r.amount;
  return { sessionsHeld: sessionIds.size, rows: list, total, pending, mode };
}
