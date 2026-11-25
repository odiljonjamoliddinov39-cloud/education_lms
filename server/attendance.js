import { requireAuth, requirePermission } from './auth.js';
import { findById } from './store.js';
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
  const thisMonth = today.slice(0, 7);
  const prev = new Date(Date.UTC(Number(thisMonth.slice(0, 4)), Number(thisMonth.slice(5)) - 2, 1)).toISOString().slice(0, 7);
  const out = [];
  for (const m of [prev, thisMonth]) {
    for (const d of lessonDays(group, m).days) if (d < today && !marked.has(d) && !movedAway.has(d)) out.push(d);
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
    const groupMoves = moves.list().filter((m) => m.groupId === group.id);
    const movedAway = new Map(groupMoves.map((m) => [m.from, m.to]));
    const movedIn = new Map(groupMoves.map((m) => [m.to, m.from]));
    const { days, source } = lessonDays(group, month);
    const all = [...new Set([...days, ...groupMoves.filter((m) => monthOf(m.from) === month).map((m) => m.from)])].sort();
    const items = all.map((date) => {
      let status;
      if (movedAway.has(date) && !days.includes(date)) status = 'moved';
      else if (marked.has(date)) status = 'held';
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
    res.json({ ok: true, marked: roster.length });
  });

  app.post('/api/groups/:id/attendance/:date/move', ...gate, (req, res) => {
    const group = load(req, res); if (!group) return;
    const from = req.params.date; const to = String(req.body?.to || '');
    if (!validDate(from) || !validDate(to)) return res.status(400).json({ error: 'Enter a valid date' });
    const today = todayIso();
    if (to < today) return res.status(400).json({ error: 'A lesson can only be moved to today or a later day' });
    if (to === from) return res.status(400).json({ error: 'Pick a different day' });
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
    const text = `#dars_kochirildi\nGuruh: ${group.name}\nUstoz: ${teacherNames(group).join(', ') || '—'}\n${from} → ${to}\nKo‘chirgan: ${actor(req)}`;
    const row = moves.create({ groupId: group.id, from, to, by: actor(req), at: new Date().toISOString(), text });
    if (group.tgChatId) { try { sendMessage?.(group.tgChatId, text); } catch { /* best effort */ } }
    res.status(201).json({ item: row });
  });
}
