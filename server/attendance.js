import { requireAuth, requirePermission } from './auth.js';
import { findById } from './store.js';
import { hasPermission } from './roles.js';
import { createCollection } from './collection.js';
import { groups, students, lessons, isArchived, isOnBreak, inactiveGroupIds } from './entities.js';
import { lessonDays, monthLessonCap, todayIso } from './payments.js';
import { groupLessonsLeft } from './finance.js';
import { getConfig, parseTimeRange, overlaps, DAYS } from './schedule.js';
import { isHoliday } from './holidays.js';
import { raterOf } from './studentCard.js';
import { notifyLessonChanged, notifyAbsences, newlyAbsent } from './lessonAlerts.js';

// Attendance of a group, day by day.
//   * It is marked only on the group's lesson days, and never ahead of time.
//   * A past lesson day without attendance shows red; the teacher marks it or moves the lesson.
//   * A day with attendance is a lesson taught: it comes off every student's package and earns the teacher's KPI.
//   * A lesson that did not happen is moved to another day; the Telegram group is told (#dars_kochirildi).
// The group's lesson days are its calendar (weekly days, or the days marked by hand); a move changes the calendar.

const moves = createCollection('lessonMoves');
// A lesson the teacher said was never held: its attendance is cleared and the day stays red (no pay for it).
const misses = createCollection('lessonMisses');
export const missedOn = (groupId) => new Set(misses.list().filter((m) => m.groupId === groupId).map((m) => m.date));
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);
const lessonDate = (l) => l.date || (l.createdAt ? tashkentDay(l.createdAt) : '');
const monthOf = (d) => d.slice(0, 7);
const validDate = (d) => typeof d === 'string' && ISO_DATE.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();

export function markedDates(groupId, rows = lessons.list()) {
  const set = new Set();
  for (const l of rows) {
    if (l.groupId !== groupId || l.baseOnly || !l.attendance || !Object.keys(l.attendance).length) continue;
    set.add(lessonDate(l));
  }
  return set;
}

// Why attendance cannot be marked on this lesson record, or '' when it can.
export function attendanceBlock(lesson) {
  const date = lessonDate(lesson);
  if (!validDate(date)) return '';
  if (date > todayIso()) return 'Attendance cannot be marked before the lesson day';
  const group = groups.get(lesson.groupId);
  if (!group) return '';
  const { days, source } = lessonDays(group, monthOf(date));
  if (source === 'none') return ''; // a group with no lesson days yet: nothing to check against
  if (!days.includes(date)) return 'This is not a lesson day of the group. Add the day to its calendar, or move the lesson.';
  return '';
}

// Past lesson days (this month and the last) with no attendance and not moved away: the red ones.
export function missedDates(group, rows = lessons.list()) {
  const today = todayIso();
  const marked = markedDates(group.id, rows);
  const movedAway = new Set(moves.list().filter((m) => m.groupId === group.id).map((m) => m.from));
  const settled = missedOn(group.id);
  const thisMonth = today.slice(0, 7);
  const prev = new Date(Date.UTC(Number(thisMonth.slice(0, 4)), Number(thisMonth.slice(5)) - 2, 1)).toISOString().slice(0, 7);
  const out = [];
  for (const m of [prev, thisMonth]) {
    for (const d of lessonDays(group, m).days) if (d < today && !marked.has(d) && !movedAway.has(d) && !settled.has(d)) out.push(d);
  }
  return out;
}
export const missedDays = (group, rows) => missedDates(group, rows).length;


// ---- cancelling a lesson: the next free day takes its place and the paid-until dates follow ----
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const weekdayName = (d) => DAYS[(weekday(d) + 6) % 7];
const sessionDaysOf = (s) => (Array.isArray(s.days) ? s.days : s.day ? [s.day] : []);
// The time of a group's lesson on a weekday, from its sessions.
function lessonTimeOn(group, dayName) {
  for (const s of group.sessions || []) {
    if (!sessionDaysOf(s).includes(dayName)) continue;
    const t = parseTimeRange(s.time);
    if (t) return { ...t, room: s.room || '' };
  }
  return null;
}
// The first day after the cancelled one (never before today) when the group can have this lesson: a working day of its timetable
// with a row at that time, no holiday, not already a lesson day, and the teachers and the room are free. The group's own weekdays
// are tried first, then any other working day.
export function nextFreeDay(group, from, today = todayIso()) {
  const mode = group.mode === 'online' ? 'online' : 'offline';
  const cfg = getConfig(mode);
  const t = lessonTimeOn(group, weekdayName(from));
  const own = new Set((group.sessions || []).flatMap(sessionDaysOf));
  const off = inactiveGroupIds();
  const others = groups.list().filter((g) => g.id !== group.id && !off.has(g.id));
  const teachers = new Set(group.teacherIds || []);
  const allMoves = moves.list();
  const free = (d) => {
    const wd = weekdayName(d);
    if (!cfg.days.includes(wd) || isHoliday(d)) return false;
    if (t && !cfg.rows.some((r) => r.days.includes(wd) && r.start === t.start && r.end === t.end)) return false;
    const { days } = lessonDays(group, monthOf(d));
    if (days.includes(d)) return false;
    if (monthOf(d) !== monthOf(from) && days.length >= monthLessonCap(group)) return false;
    if (!t) return true;
    for (const g of others) {
      const sharesTeacher = (g.teacherIds || []).some((id) => teachers.has(id));
      const sharesRoom = mode === 'offline' && g.mode !== 'online' && t.room && (g.sessions || []).some((x) => sessionDaysOf(x).includes(wd) && String(x.room || '').trim().toLowerCase() === t.room.trim().toLowerCase());
      for (const x of g.sessions || []) {
        const p = parseTimeRange(x.time);
        if (!p || !sessionDaysOf(x).includes(wd) || !overlaps(p.start, p.end, t.start, t.end)) continue;
        // a lesson of theirs that was moved away from this weekday's date leaves the slot free
        if (allMoves.some((m) => m.groupId === g.id && m.from === d)) continue;
        if (sharesTeacher || (sharesRoom && String(x.room || '').trim().toLowerCase() === t.room.trim().toLowerCase())) return false;
      }
      // a lesson moved onto this day
      for (const m of allMoves.filter((x) => x.groupId === g.id && x.to === d)) {
        const p = m.toStart ? { start: m.toStart, end: m.toEnd } : t;
        if (overlaps(p.start, p.end, t.start, t.end) && (g.teacherIds || []).some((id) => teachers.has(id))) return false;
      }
    }
    return true;
  };
  const start = addDays(from >= today ? from : addDays(today, -1), 1);
  for (const ownOnly of [true, false]) {
    for (let i = 0; i < 70; i++) {
      const d = addDays(start, i);
      if (ownOnly && !own.has(weekdayName(d))) continue;
      if (free(d)) return { to: d, start: t?.start || '', end: t?.end || '' };
    }
  }
  return null;
}
// A lesson inside the paid period that goes to a day after it uses up one paid lesson less: the student's paid-until date moves to
// the next lesson day, so what they paid for is still the same number of lessons.
function shiftPaidUntil(group, from, to) {
  const shifted = [];
  for (const s of students.list().filter((x) => x.groupId === group.id && !isArchived(x))) {
    const due = s.dueDate;
    if (!ISO_DATE.test(due || '') || !(from <= due && to > due)) continue;
    let next = null;
    for (let i = 0; i < 6 && !next; i++) {
      const m = addDays(`${monthOf(due)}-01`, i * 31).slice(0, 7);
      next = lessonDays(group, m).days.find((d) => d > due) || null;
    }
    if (!next) continue;
    students.update(s.id, { dueDate: next });
    shifted.push({ studentId: s.id, from: due, to: next });
  }
  return shifted;
}

export function registerAttendanceRoutes(app, { canManageGroup, sendMessage }) {
  const gate = [requireAuth, requirePermission('lessons')];
  const load = (req, res) => {
    const group = groups.get(req.params.id);
    if (!group) { res.status(404).json({ error: 'Group not found' }); return null; }
    if (!canManageGroup(req, group.id)) { res.status(403).json({ error: 'You are not assigned to this group' }); return null; }
    return group;
  };
  const actor = (req) => findById(req.auth.sub)?.name || '';
  const teacherNames = (g) => (g.teacherIds || []).map((id) => findById(id)?.name).filter(Boolean);

  app.get('/api/groups/:id/attendance', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const today = todayIso();
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : today.slice(0, 7);
    const marked = markedDates(group.id);
    const missedAll = missedOn(group.id);
    const groupMoves = moves.list().filter((m) => m.groupId === group.id);
    const movedAway = new Map(groupMoves.map((m) => [m.from, m.to]));
    const movedIn = new Map(groupMoves.map((m) => [m.to, m.from]));
    const { days, source } = lessonDays(group, month);
    const all = [...new Set([...days, ...groupMoves.filter((m) => monthOf(m.from) === month).map((m) => m.from)])].sort();
    const items = all.map((date) => {
      let status;
      if (movedAway.has(date) && !days.includes(date)) status = 'moved';
      else if (marked.has(date)) status = 'held';
      else if (date <= today && missedAll.has(date)) status = 'missing'; // the teacher said it was never held
      else if (date > today) status = 'pending';
      else if (date === today) status = 'today';
      else status = 'missing';
      return { date, weekday: weekday(date), status, movedTo: movedAway.get(date) || '', movedFrom: movedIn.get(date) || '' };
    });
    res.json({
      month, today, source, days: items, missing: items.filter((d) => d.status === 'missing').length,
      students: groupLessonsLeft(group.id),
      moves: groupMoves.filter((m) => monthOf(m.from) === month || monthOf(m.to) === month).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5),
    });
  });

  // One click: everybody in the group was present on that day (the teacher can adjust each student in Lessons).
  app.post('/api/groups/:id/attendance/:date/mark', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const date = req.params.date;
    if (!validDate(date)) return res.status(400).json({ error: 'Enter a valid date' });
    if (date > todayIso()) return res.status(409).json({ error: 'Attendance cannot be marked before the lesson day' });
    const { days, source } = lessonDays(group, monthOf(date));
    if (source !== 'none' && !days.includes(date)) return res.status(409).json({ error: 'This is not a lesson day of the group. Add the day to its calendar, or move the lesson.' });
    let rows = lessons.list().filter((l) => l.groupId === group.id && !l.baseOnly && lessonDate(l) === date);
    if (!rows.length) rows = [lessons.create({ period: date.slice(5), topic: `Lesson ${date}`, groupId: group.id, date, materials: [], attendance: {}, ratings: {}, status: 'draft' })];
    const roster = students.list().filter((s) => s.groupId === group.id && !isArchived(s) && !isOnBreak(s) && (!s.createdAt || tashkentDay(s.createdAt) <= date));
    const lesson = rows[0];
    const attendance = { ...(lesson.attendance || {}) };
    const now = new Date().toISOString();
    for (const s of roster) if (!attendance[s.id]) attendance[s.id] = { present: true, markedAt: now };
    lessons.update(lesson.id, { attendance });
    for (const m of misses.list().filter((x) => x.groupId === group.id && x.date === date)) misses.remove(m.id);
    res.json({ ok: true, marked: roster.length });
  });

  app.post('/api/groups/:id/attendance/:date/move', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const from = req.params.date; const to = String(req.body?.to || '');
    if (!validDate(from) || !validDate(to)) return res.status(400).json({ error: 'Enter a valid date' });
    const today = todayIso();
    if (to < today) return res.status(400).json({ error: 'A lesson can only be moved to today or a later day' });
    if (to === from) return res.status(400).json({ error: 'Pick a different day' });
    const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
    const toStart = String(req.body?.start || ''); const toEnd = String(req.body?.end || '');
    if ((toStart || toEnd) && (!HM.test(toStart) || !HM.test(toEnd) || toEnd <= toStart)) return res.status(400).json({ error: 'Enter the new time like 14:00 – 15:30' });
    const fromDays = lessonDays(group, monthOf(from)).days;
    if (!fromDays.includes(from)) return res.status(409).json({ error: 'This is not a lesson day of the group' });
    if (markedDates(group.id).has(from)) return res.status(409).json({ error: 'Attendance is already marked on this day' });
    const toDaysCurrent = lessonDays(group, monthOf(to)).days;
    if (toDaysCurrent.includes(to)) return res.status(409).json({ error: 'The group already has a lesson on that day' });
    const sameMonth = monthOf(from) === monthOf(to);
    if (!sameMonth && toDaysCurrent.length >= monthLessonCap(group)) return res.status(409).json({ error: `That month already has ${monthLessonCap(group)} lessons (the group's plan): remove a day from its calendar first` });
    const calendar = { ...(group.calendar || {}) };
    calendar[monthOf(from)] = fromDays.filter((d) => d !== from).concat(sameMonth ? [to] : []).sort();
    if (!sameMonth) calendar[monthOf(to)] = [...toDaysCurrent, to].sort();
    groups.update(group.id, { calendar });
    for (const m of misses.list().filter((x) => x.groupId === group.id && x.date === to)) misses.remove(m.id);
    const shifted = shiftPaidUntil(groups.get(group.id), from, to);
    const text = `#dars_kochirildi\nGuruh: ${group.name}\nUstoz: ${teacherNames(group).join(', ') || '—'}\n${from} → ${to}\nKo‘chirgan: ${actor(req)}`;
    const when = toStart ? ` ${toStart}–${toEnd}` : '';
    const row = moves.create({ groupId: group.id, from, to, toStart, toEnd, shifted, by: actor(req), at: new Date().toISOString(), text: text.replace(`${from} → ${to}`, `${from} → ${to}${when}`) });
    if (group.tgChatId) { try { sendMessage?.(group.tgChatId, row.text); } catch { /* best effort */ } }
    notifyLessonChanged('moved', group, { from, to, start: toStart, end: toEnd, actorId: req.auth.sub, by: actor(req) });
    res.status(201).json({ item: row });
  });

  // ---- one lesson of one day, as the teacher sees it from the timetable ----
  const rosterOn = (group, date) => students.list().filter((s) => s.groupId === group.id && !isArchived(s) && !isOnBreak(s) && (!s.createdAt || tashkentDay(s.createdAt) <= date))
    .sort((a, b) => a.name.localeCompare(b.name));
  const dayRows = (group, date) => lessons.list().filter((l) => l.groupId === group.id && !l.baseOnly && lessonDate(l) === date);
  // A day is a lesson day of the group when it is on its calendar, or a lesson was moved onto it.
  const isLessonDay = (group, date) => {
    const { days, source } = lessonDays(group, monthOf(date));
    return source === 'none' || days.includes(date) || moves.list().some((m) => m.groupId === group.id && m.to === date);
  };
  const dayView = (group, date, req) => {
    const rows = dayRows(group, date);
    const lesson = rows.find((l) => l.attendance && Object.keys(l.attendance).length) || rows[0] || null;
    const missed = missedOn(group.id).has(date);
    const marked = markedDates(group.id).has(date);
    const movedTo = moves.list().find((m) => m.groupId === group.id && m.from === date) || null;
    const today = todayIso();
    const topics = lessons.list().filter((l) => l.groupId === group.id && l.baseOnly)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .map((l) => ({ id: l.id, topic: l.topic, period: l.period || '' }));
    const current = lesson && lesson.baseLessonId ? lesson : null;
    return {
      group: { id: group.id, name: group.name, hasBase: Boolean(group.baseId) },
      date, today, canMark: date <= today && !movedTo,
      canRate: hasPermission(req.auth.role, 'ratings'),
      state: marked ? 'done' : missed ? 'missing' : movedTo && !isLessonDay(group, date) ? 'moved' : '',
      moved: movedTo ? { to: movedTo.to, start: movedTo.toStart || '', end: movedTo.toEnd || '' } : null,
      lessonId: lesson?.id || null,
      topicId: current ? current.id : '',
      currentTopic: lesson && !current ? lesson.topic : '',
      topics: current ? [{ id: current.id, topic: current.topic, period: current.period || '' }, ...topics] : topics,
      students: rosterOn(group, date).map((s) => ({
        id: s.id, name: s.name, trial: Boolean(s.isTrial),
        present: lesson?.attendance?.[s.id] ? Boolean(lesson.attendance[s.id].present) : null,
        stars: lesson?.ratings?.[s.id]?.stars || 0,
      })),
    };
  };

  app.get('/api/groups/:id/lesson-day/:date', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const date = req.params.date;
    if (!validDate(date)) return res.status(400).json({ error: 'Enter a valid date' });
    res.json(dayView(group, date, req));
  });

  // Save: the teacher marked every student, so the lesson was taught (green; the teacher is paid for the day).
  app.post('/api/groups/:id/lesson-day/:date/save', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const date = req.params.date;
    if (!validDate(date)) return res.status(400).json({ error: 'Enter a valid date' });
    if (date > todayIso()) return res.status(409).json({ error: 'Attendance cannot be marked before the lesson day' });
    if (!isLessonDay(group, date)) return res.status(409).json({ error: 'This is not a lesson day of the group. Add the day to its calendar, or move the lesson.' });
    if (moves.list().some((m) => m.groupId === group.id && m.from === date && !lessonDays(group, monthOf(date)).days.includes(date))) return res.status(409).json({ error: 'This lesson was moved to another day' });
    const roster = rosterOn(group, date);
    const body = req.body || {};
    const att = body.attendance && typeof body.attendance === 'object' ? body.attendance : {};
    if (!roster.length) return res.status(400).json({ error: 'There are no students in this group' });
    if (roster.some((s) => typeof att[s.id] !== 'boolean')) return res.status(400).json({ error: 'Mark every student: came or absent' });
    const rates = body.ratings && typeof body.ratings === 'object' ? body.ratings : {};
    for (const [id, v] of Object.entries(rates)) {
      if (!roster.some((s) => s.id === id)) return res.status(400).json({ error: 'Some students are not in this lesson' });
      if (!Number.isInteger(Number(v)) || Number(v) < 1 || Number(v) > 5) return res.status(400).json({ error: 'Stars are a whole number from 1 to 5' });
    }
    if (Object.keys(rates).length && !hasPermission(req.auth.role, 'ratings')) return res.status(403).json({ error: 'You do not have permission to rate students' });

    // The lesson record of the day: the one the teacher picked from the base, else the one already there, else a new one.
    let lesson = null;
    const rows = dayRows(group, date);
    const pickId = String(body.topicId || '');
    if (pickId) {
      const pick = lessons.get(pickId);
      if (!pick || pick.groupId !== group.id) return res.status(400).json({ error: 'Pick the topic from the list' });
      if (pick.baseOnly) lesson = lessons.update(pick.id, { baseOnly: false, date, status: 'published', attendance: {}, ratings: {} });
      else if (lessonDate(pick) === date) lesson = pick;
      else return res.status(400).json({ error: 'That topic was already taught' });
      for (const r of rows) if (r.id !== lesson.id && r.topic === `Lesson ${date}` && !Object.keys(r.attendance || {}).length) lessons.remove(r.id);
    } else lesson = rows.find((l) => l.attendance && Object.keys(l.attendance).length) || rows[0] || lessons.create({ period: date.slice(5), topic: `Lesson ${date}`, groupId: group.id, date, materials: [], attendance: {}, ratings: {}, status: 'draft' });
    const now = new Date().toISOString();
    const attendance = Object.fromEntries(roster.map((s) => [s.id, { present: att[s.id], markedAt: now }]));
    const ratings = { ...(lesson.ratings || {}) };
    for (const [id, v] of Object.entries(rates)) { ratings[id] = { stars: Number(v), ratedAt: now, by: raterOf(group, req.auth.sub) }; students.update(id, { rating: Number(v), ratedAt: now }); }
    const absentNow = newlyAbsent(lesson.attendance, attendance);
    lessons.update(lesson.id, { attendance, ratings });
    notifyAbsences(group, date, absentNow, req.auth.sub);
    for (const m of misses.list().filter((x) => x.groupId === group.id && x.date === date)) misses.remove(m.id);
    res.json(dayView(group, date, req));
  });

  // Cancelled: the lesson is not held. The next free day takes its place on the calendar, the Telegram group is told, and the
  // students' paid-until dates follow. Marks already made for the day are cleared (nobody is paid for a lesson that did not happen).
  app.get('/api/groups/:id/lesson-day/:date/next-free', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const date = req.params.date;
    if (!validDate(date)) return res.status(400).json({ error: 'Enter a valid date' });
    if (!isLessonDay(group, date)) return res.status(409).json({ error: 'This is not a lesson day of the group' });
    res.json({ next: nextFreeDay(group, date) });
  });
  app.post('/api/groups/:id/lesson-day/:date/cancel', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const from = req.params.date;
    if (!validDate(from)) return res.status(400).json({ error: 'Enter a valid date' });
    const fromDays = lessonDays(group, monthOf(from)).days;
    if (!fromDays.includes(from)) return res.status(409).json({ error: 'This is not a lesson day of the group, or it was already moved' });
    const pick = nextFreeDay(group, from);
    if (!pick) return res.status(409).json({ error: 'No free day was found in the next 10 weeks. Move the lesson by hand.' });
    const to = pick.to;
    const previous = {};
    for (const l of dayRows(group, from)) {
      if (l.attendance && Object.keys(l.attendance).length) { previous[l.id] = l.attendance; lessons.update(l.id, { attendance: {} }); }
    }
    for (const m of misses.list().filter((x) => x.groupId === group.id && x.date === from)) misses.remove(m.id);
    const toDays = lessonDays(group, monthOf(to)).days;
    const sameMonth = monthOf(from) === monthOf(to);
    const calendar = { ...(group.calendar || {}) };
    calendar[monthOf(from)] = fromDays.filter((d) => d !== from).concat(sameMonth ? [to] : []).sort();
    if (!sameMonth) calendar[monthOf(to)] = [...toDays, to].sort();
    groups.update(group.id, { calendar });
    const shifted = shiftPaidUntil(groups.get(group.id), from, to);
    const when = pick.start ? ` ${pick.start}–${pick.end}` : '';
    const text = `#dars_bekor_qilindi\nGuruh: ${group.name}\nUstoz: ${teacherNames(group).join(', ') || '—'}\n${from} → ${to}${when}\nBekor qilgan: ${actor(req)}`;
    const row = moves.create({ groupId: group.id, from, to, toStart: pick.start, toEnd: pick.end, reason: 'cancelled', previousAttendance: previous, shifted, by: actor(req), at: new Date().toISOString(), text });
    if (group.tgChatId) { try { sendMessage?.(group.tgChatId, text); } catch { /* best effort */ } }
    notifyLessonChanged('cancelled', group, { from, to, start: pick.start, end: pick.end, actorId: req.auth.sub, by: actor(req) });
    res.status(201).json({ item: row, next: pick, shifted: shifted.length, view: dayView(groups.get(group.id), from, req) });
  });
}
