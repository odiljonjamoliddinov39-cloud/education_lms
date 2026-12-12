import { requireAuth } from './auth.js';
import { hasPermission, getRole } from './roles.js';
import { findById } from './store.js';
import { createCollection } from './collection.js';
import { groups, students, lessons, homework, isArchived, isOnBreak, presentOf } from './entities.js';
import { lessonDays, todayIso } from './payments.js';
import { isHoliday, holidayName } from './holidays.js';
import { studentPackageView } from './finance.js';
import { mainTeachersOf, supportTeachersOf } from './finance.js';

// The student card (Students page): who the student is, the lessons of the package they are on, the month calendar,
// Telegram and contact, how long they have studied, the stars they got for lessons and homework, and the staff's notes.
// Read by the staff who may see the student (a teacher: their own groups; a support teacher: the groups they assist; an
// unscoped role: everyone) — never by a student's own portal account. Notes are staff-only.

const notes = createCollection('studentNotes');
const MAX_NOTE = 1000;
const DAY = 86400000;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
// Who is rating / writing: their name and whether they are the group's main teacher, its support teacher or someone else.
export function raterOf(group, userId) {
  const kind = group && (group.assistant?.staffId === userId || supportTeachersOf(group).includes(userId)) ? 'support'
    : group && mainTeachersOf(group).includes(userId) ? 'teacher' : 'staff';
  return { id: userId, name: findById(userId)?.name || '', kind };
}
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);
const dayNum = (d) => Date.parse(`${d}T00:00:00Z`) / DAY;
const fromNum = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const monthEnd = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}`; };
const lessonDate = (l) => l.date || (l.createdAt ? tashkentDay(l.createdAt) : '');

// "3 months 8 days" between two days, calendar months first, then the days left.
export function monthsAndDays(from, to) {
  if (!from || !to || to < from) return { months: 0, days: 0, totalDays: 0 };
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  months = Math.max(0, months);
  const at = new Date(Date.UTC(fy, fm - 1 + months, fd));
  // a month that has no such day (31st) ends on its last day
  if (at.getUTCDate() !== fd) at.setUTCDate(0);
  const days = Math.max(0, Math.round((dayNum(to) - at.getTime() / DAY)));
  return { months, days, totalDays: Math.round(dayNum(to) - dayNum(from)) };
}

// Days of a break that fall between two days (an open break runs to `to`).
function pausedDays(student, from, to) {
  const list = [...(student.pauses || [])];
  if (isOnBreak(student) && student.breakSince) list.push({ from: student.breakSince, to: null });
  let total = 0;
  for (const p of list) {
    const a = Math.max(dayNum(p.from), dayNum(from));
    const b = Math.min(dayNum(p.to || to), dayNum(to));
    if (b >= a) total += b - a + 1;
  }
  return total;
}

// +998 90 *** ** 41 — never the whole number.
function maskPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length < 7) return d ? '***' : '';
  return `${d.length > 9 ? `+${d.slice(0, d.length - 9)} ` : ''}${d.slice(-9, -7)} *** ** ${d.slice(-2)}`;
}

const weekdayShort = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };
function scheduleOf(group) {
  const rows = [];
  for (const s of group?.sessions || []) {
    const days = (Array.isArray(s.days) ? s.days : s.day ? [s.day] : []).filter((d) => d in weekdayShort);
    if (days.length) rows.push({ days, time: s.time || '', room: s.room || '' });
  }
  return rows;
}

const tariffs = createCollection('tariffs');
const tariffName = (id) => tariffs.get(id)?.name || '';

export function registerStudentCardRoutes(app, { isScopedToOwnGroups, readableGroupIds }) {
  function loadStudent(req, res) {
    if (req.auth.role === 'student') { res.status(403).json({ error: 'You do not have permission to do that' }); return null; }
    const s = students.get(req.params.id);
    if (!s) { res.status(404).json({ error: 'Student not found' }); return null; }
    const g = groups.get(s.groupId);
    const assists = Boolean(g) && (g.assistant?.staffId === req.auth.sub || supportTeachersOf(g).includes(req.auth.sub));
    if (isScopedToOwnGroups(req.auth) && !assists && !readableGroupIds(req).has(s.groupId)) { res.status(403).json({ error: 'You are not assigned to this group' }); return null; }
    return s;
  }
  const personOf = (req, group) => raterOf(group, req.auth.sub);

  // Stars for lessons and homework, newest first. `lessonNos` maps a lesson day to its place in the package.
  function ratingsOf(s, group, pkg) {
    const place = new Map((pkg?.lessons || []).map((x) => [x.date, x.n]));
    const lessonStars = [];
    for (const l of lessons.list()) {
      if (l.groupId !== s.groupId) continue;
      const r = l.ratings?.[s.id]; if (!r?.stars) continue;
      const date = lessonDate(l);
      lessonStars.push({ stars: r.stars, date, no: place.get(date) || null, by: r.by || null, at: r.ratedAt || '' });
    }
    const homeworkStars = [];
    for (const h of homework.list()) {
      if (h.groupId !== s.groupId) continue;
      const sub = h.submissions?.[s.id]; if (!sub?.stars) continue;
      homeworkStars.push({ stars: sub.stars, date: (sub.starsAt || '').slice(0, 10) || h.dueDate || '', title: h.title || '', by: sub.starsBy || null, at: sub.starsAt || '' });
    }
    const byNewest = (a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at).localeCompare(String(a.at));
    return { lesson: lessonStars.sort(byNewest), homework: homeworkStars.sort(byNewest) };
  }

  function noteView(n) { return { id: n.id, text: n.text, authorId: n.authorId, authorName: n.authorName, kind: n.kind, roleName: n.roleName || '', groupLevel: n.groupLevel || '', createdAt: n.createdAt }; }
  const notesOf = (id) => notes.list().filter((n) => n.studentId === id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  // ---- the card
  app.get('/api/students/:id/card', requireAuth, (req, res) => {
    const s = loadStudent(req, res); if (!s) return;
    const g = groups.get(s.groupId) || null;
    const today = todayIso();
    const joined = s.createdAt ? tashkentDay(s.createdAt) : '';
    const pkg = studentPackageView(s.id);
    const paused = joined ? pausedDays(s, joined, today) : 0;
    const studied = joined ? monthsAndDays(fromNum(dayNum(joined) + paused), today) : { months: 0, days: 0, totalDays: 0 };
    const rt = ratingsOf(s, g, pkg);
    const sees = hasPermission(req.auth.role, 'students');
    const status = isArchived(s) ? 'archived' : s.isTrial ? 'trial' : isOnBreak(s) ? 'break' : 'learning';
    res.json({
      id: s.id, name: s.name,
      group: g ? { id: g.id, name: g.name, level: g.level || '', mode: g.mode === 'online' ? 'online' : 'offline', schedule: scheduleOf(g) } : null,
      tariff: g?.tariffId ? tariffName(g.tariffId) : '',
      packageLessons: pkg?.size || 12,
      package: pkg,
      telegram: { linked: Boolean(s.telegramChatId), username: s.telegramUsername || '', id: sees && s.telegramChatId ? String(s.telegramChatId) : '' },
      phone: maskPhone(s.parentPhone),
      study: { status, since: joined, breakSince: isOnBreak(s) ? s.breakSince || '' : '', months: studied.months, days: studied.days, pausedDays: paused },
      ratings: { lesson: rt.lesson.slice(0, 3), homework: rt.homework.slice(0, 3), lessonTotal: rt.lesson.length, homeworkTotal: rt.homework.length },
      notes: notesOf(s.id).slice(0, 50).map(noteView),
      canEdit: hasPermission(req.auth.role, 'students'),
    });
  });

  // ---- the month calendar (the group's lesson days, with what happened on them)
  app.get('/api/students/:id/card/calendar', requireAuth, (req, res) => {
    const s = loadStudent(req, res); if (!s) return;
    const g = groups.get(s.groupId); if (!g) return res.json({ month: '', days: [], holidays: [] });
    const today = todayIso();
    const month = ISO_MONTH.test(String(req.query.month || '')) ? String(req.query.month) : today.slice(0, 7);
    const pkg = studentPackageView(s.id);
    const inPackage = new Map((pkg?.lessons || []).map((x) => [x.date, x]));
    const held = new Map();
    for (const l of lessons.list()) {
      if (l.groupId !== g.id || l.baseOnly || !l.attendance || !Object.keys(l.attendance).length) continue;
      const d = lessonDate(l); if (d && d.startsWith(month) && !held.has(d)) held.set(d, l.attendance);
    }
    const planned = new Set(lessonDays(g, month).days);
    const days = [...new Set([...planned, ...held.keys()])].sort().map((d) => {
      const pk = inPackage.get(d);
      let status = d < today ? 'unmarked' : d === today ? 'today' : 'upcoming';
      if (held.has(d)) status = presentOf(held.get(d)[s.id]) === false ? 'absent' : 'came';
      return { date: d, status, inPackage: Boolean(pk), n: pk?.n || null };
    });
    const holidays = [];
    for (let d = `${month}-01`; d <= monthEnd(month); d = fromNum(dayNum(d) + 1)) if (isHoliday(d)) holidays.push({ date: d, name: holidayName(d) || '' });
    res.json({ month, today, days, holidays, range: { from: pkg?.from || null, to: pkg?.to || null } });
  });

  // ---- every held lesson of the student: came / absent
  app.get('/api/students/:id/attendance', requireAuth, (req, res) => {
    const s = loadStudent(req, res); if (!s) return;
    const joined = s.createdAt ? tashkentDay(s.createdAt) : '';
    const items = [];
    for (const l of lessons.list()) {
      if (l.groupId !== s.groupId || l.baseOnly || !l.attendance || !Object.keys(l.attendance).length) continue;
      const date = lessonDate(l);
      if (!date || (joined && date < joined)) continue;
      if (!(s.id in l.attendance) && !joined) continue;
      items.push({ date, came: presentOf(l.attendance[s.id]) !== false, topic: /^Lesson \d{4}-\d{2}-\d{2}$/.test(l.topic || '') ? '' : (l.topic || '') });
    }
    // one row per day (a day can have several lesson rows)
    const byDay = new Map(); for (const x of items) if (!byDay.has(x.date)) byDay.set(x.date, x);
    const list = [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date));
    res.json({ items: list, came: list.filter((x) => x.came).length, absent: list.filter((x) => !x.came).length });
  });

  // ---- the whole history of stars
  app.get('/api/students/:id/ratings', requireAuth, (req, res) => {
    const s = loadStudent(req, res); if (!s) return;
    res.json(ratingsOf(s, groups.get(s.groupId) || null, studentPackageView(s.id)));
  });

  // ---- staff notes
  app.get('/api/students/:id/notes', requireAuth, (req, res) => {
    const s = loadStudent(req, res); if (!s) return;
    res.json({ items: notesOf(s.id).map(noteView) });
  });
  app.post('/api/students/:id/notes', requireAuth, (req, res) => {
    const s = loadStudent(req, res); if (!s) return;
    const text = String(req.body?.text ?? '').trim();
    if (!text) return res.status(400).json({ error: 'Write the note first' });
    if (text.length > MAX_NOTE) return res.status(400).json({ error: `A note can have at most ${MAX_NOTE} characters` });
    const g = groups.get(s.groupId) || null;
    const who = personOf(req, g);
    const row = notes.create({
      studentId: s.id, text, authorId: who.id, authorName: who.name, kind: who.kind,
      roleName: who.kind === 'staff' ? (getRole(findById(req.auth.sub)?.role)?.name || '') : '',
      groupLevel: g?.level || '', createdAt: new Date().toISOString(),
    });
    res.status(201).json({ item: noteView(row) });
  });
  app.delete('/api/students/:id/notes/:noteId', requireAuth, (req, res) => {
    const s = loadStudent(req, res); if (!s) return;
    const n = notes.get(req.params.noteId);
    if (!n || n.studentId !== s.id) return res.status(404).json({ error: 'Note not found' });
    // the author, or someone who manages students
    if (n.authorId !== req.auth.sub && !hasPermission(req.auth.role, 'students')) return res.status(403).json({ error: 'Only the author can remove a note' });
    notes.remove(n.id);
    res.status(204).end();
  });
}
