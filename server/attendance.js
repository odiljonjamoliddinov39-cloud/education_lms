import { requireAuth, requirePermission } from './auth.js';
import { findById } from './store.js';
import { hasPermission } from './roles.js';
import { createCollection } from './collection.js';
import { groups, students, lessons, isArchived, isOnBreak } from './entities.js';
import { lessonDays, monthLessonCap, todayIso } from './payments.js';
import { groupLessonsLeft } from './finance.js';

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
    const text = `#dars_kochirildi\nGuruh: ${group.name}\nUstoz: ${teacherNames(group).join(', ') || '—'}\n${from} → ${to}\nKo‘chirgan: ${actor(req)}`;
    const when = toStart ? ` ${toStart}–${toEnd}` : '';
    const row = moves.create({ groupId: group.id, from, to, toStart, toEnd, by: actor(req), at: new Date().toISOString(), text: text.replace(`${from} → ${to}`, `${from} → ${to}${when}`) });
    if (group.tgChatId) { try { sendMessage?.(group.tgChatId, row.text); } catch { /* best effort */ } }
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
    for (const [id, v] of Object.entries(rates)) { ratings[id] = { stars: Number(v), ratedAt: now }; students.update(id, { rating: Number(v), ratedAt: now }); }
    lessons.update(lesson.id, { attendance, ratings });
    for (const m of misses.list().filter((x) => x.groupId === group.id && x.date === date)) misses.remove(m.id);
    res.json(dayView(group, date, req));
  });

  // Missed: the lesson was never held. Marks are cleared, the day goes red and nobody is paid for it.
  app.post('/api/groups/:id/lesson-day/:date/missed', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const date = req.params.date;
    if (!validDate(date)) return res.status(400).json({ error: 'Enter a valid date' });
    if (date > todayIso()) return res.status(409).json({ error: 'A lesson that has not come yet can be moved, not marked as missed' });
    if (!isLessonDay(group, date)) return res.status(409).json({ error: 'This is not a lesson day of the group' });
    const previous = {};
    for (const l of dayRows(group, date)) {
      if (l.attendance && Object.keys(l.attendance).length) { previous[l.id] = l.attendance; lessons.update(l.id, { attendance: {} }); }
    }
    if (!missedOn(group.id).has(date)) misses.create({ groupId: group.id, date, by: actor(req), at: new Date().toISOString(), previous });
    res.json(dayView(group, date, req));
  });
}
