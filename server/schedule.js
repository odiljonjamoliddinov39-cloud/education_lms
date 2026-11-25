import { randomUUID } from 'node:crypto';
import { createCollection } from './collection.js';
import { getSetting, setSetting } from './settings.js';
import { requireAuth } from './auth.js';
import { hasPermission, getRole } from './roles.js';
import { findById, listUsers, updateUser } from './store.js';
import { groups, students, lessons, isArchived, inactiveGroupIds } from './entities.js';

// The weekly timetable for admin and manager.
//
// - Two separate timetables (online / offline), each with its own days and
//   time rows, edited from the "Jadvalni tahrirlash" screen.
// - A group's lessons are still its `sessions` ({ days, time, room }); the
//   timetable reads them (the typed time is parsed) and placing a lesson
//   from a cell writes them back, so the Groups page keeps working.
// - A teacher is "free" in a slot when their online/offline status fits the
//   timetable and no other lesson overlaps that slot; rooms likewise.
// - Every lesson in a cell has its own dot, judged on the lesson's date (this
//   week's date for that weekday): green when the group's attendance is filled in
//   for that date, red when the lesson has ended and it is not, no dot while the
//   lesson is still to come or running and not yet marked (see lessonDot).

const rooms = createCollection('rooms');
const lessonMoves = createCollection('lessonMoves');
const lessonMisses = createCollection('lessonMisses');

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_INDEX = Object.fromEntries(DAYS.map((d, i) => [d, i]));
const MODES = ['online', 'offline'];
const TEACHING_MODES = ['online', 'offline', 'both'];
const DEFAULT_LESSON_MINUTES = 90;
const MAX_ROWS = 40;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- times ----------
export const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const overlaps = (aStart, aEnd, bStart, bEnd) => toMin(aStart) < toMin(bEnd) && toMin(bStart) < toMin(aEnd);

// Reads the free-text times groups were typed with: "10: 00-11 30",
// "14 00-15 30", "16:00–17:30", "21:20" (no end: a standard lesson length
// is assumed). Anything it can't read comes back null rather than guessed.
export function parseTimeRange(text, minutes = DEFAULT_LESSON_MINUTES) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const clean = text.replace(/[–—−]/g, '-');
  const found = [];
  const re = /(\d{1,2})\s*[:.\s]\s*(\d{2})(?!\d)/g;
  let m;
  while ((m = re.exec(clean)) && found.length < 2) {
    const h = Number(m[1]);
    const mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    found.push(h * 60 + mi);
  }
  if (!found.length) return null;
  const start = found[0];
  const end = found.length > 1 ? found[1] : start + minutes;
  if (end <= start || end > 24 * 60) return null;
  return { start: toHHMM(start), end: toHHMM(end) };
}
const timeText = (start, end) => `${start}–${end}`;

// ---------- Tashkent clock (UTC+5); SCHEDULE_NOW is a test hook ----------
export function clock() {
  const ms = (process.env.SCHEDULE_NOW ? Date.parse(process.env.SCHEDULE_NOW) : Date.now()) + 5 * 3600 * 1000;
  const d = new Date(ms);
  const date = d.toISOString().slice(0, 10);
  const weekday = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(ms - weekday * 86400000).toISOString().slice(0, 10);
  return { date, minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), monday };
}
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// ---------- config: days and time rows per timetable ----------
const DEFAULT_ROWS = [['06:30', '08:00'], ['09:00', '10:30'], ['10:30', '12:00'], ['14:00', '15:30'], ['15:30', '17:00'], ['17:00', '18:30']];
function defaultConfig() {
  const days = DAYS.slice(0, 6);
  return { days, rows: DEFAULT_ROWS.map(([start, end], i) => ({ id: `slot-${i + 1}`, start, end, days: [...days] })) };
}
export function getConfig(mode) {
  const all = getSetting('scheduleConfig') || {};
  return all[mode] || defaultConfig();
}
function saveConfig(mode, config) {
  setSetting('scheduleConfig', { ...(getSetting('scheduleConfig') || {}), [mode]: config });
}

const modeOf = (g) => (g.mode === 'online' ? 'online' : 'offline');
const sessionDays = (s) => (Array.isArray(s.days) ? s.days : s.day ? [s.day] : []).filter((d) => DAY_INDEX[d] !== undefined);
const norm = (s) => String(s || '').trim().toLowerCase();

// Which row (if any) a lesson of a group falls in.
function rowFor(config, parsed, day) {
  if (!parsed) return null;
  return config.rows.find((r) => r.days.includes(day) && r.start === parsed.start && r.end === parsed.end) || null;
}

function teachersOf(group, usersById) {
  return (group.teacherIds || []).map((id) => usersById.get(id)).filter(Boolean).map((u) => ({ id: u.id, name: u.name }));
}

// ---------- attendance ----------
// Dates are Tashkent calendar days. A lesson record without a date falls back to the day it
// was created, read on the Tashkent clock (a UTC timestamp from 00:00-05:00 there would
// otherwise land on the previous day).
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);
const lessonDate = (l) => l.date || (l.createdAt ? tashkentDay(l.createdAt) : '');

// Marked = one lesson of the group dated that day has a present/absent record for every
// student who had to be marked. A lesson not yet taught (copied from a lesson base) is no lesson.
function attendanceMarked(group, date, requiredIds, allLessons) {
  return allLessons.some((l) => !l.baseOnly && l.groupId === group.id && lessonDate(l) === date && requiredIds.every((id) => l.attendance?.[id]));
}

// The dot of one lesson on the timetable, decided only by the clock and the marks:
//   ''         nothing to show: the lesson has not started, or it is running and not yet
//              marked, or nobody was on the roster that day
//   'done'     everyone who had to be marked is marked
//   'missing'  the lesson has ended and they are not
// `date` is the day of this lesson this week; `now` is { date, minutes } on the Tashkent clock;
// start/end are "HH:MM". A lesson on a past day has ended; one today ends when the clock
// reaches its end minute; one on a later day has not started.
export function lessonDot({ now, date, start, end, required, marked, missed = false, moved = false }) {
  if (moved) return 'moved';
  if (missed && date <= now.date) return 'missing';
  if (!required) return '';
  if (date > now.date) return '';
  if (date === now.date && now.minutes < toMin(start)) return '';
  if (marked) return 'done';
  const ended = date < now.date || now.minutes >= toMin(end);
  return ended ? 'missing' : '';
}

// ---------- the timetable ----------
export function buildSchedule(mode) {
  const config = getConfig(mode);
  const users = listUsers();
  const usersById = new Map(users.map((u) => [u.id, u]));
  // An inactive group has no lessons on the board and does not keep a teacher or room busy.
  const offGroups = inactiveGroupIds();
  const allGroups = groups.list().filter((g) => !offGroups.has(g.id));
  const roomList = rooms.list();
  const now = clock();
  const allLessons = lessons.list();
  const moveRows = lessonMoves.list();
  const missRows = new Set(lessonMisses.list().map((m) => `${m.groupId}@${m.date}`));
  const rosterOf = new Map();
  for (const s of students.list()) {
    if (isArchived(s)) continue;
    if (!rosterOf.has(s.groupId)) rosterOf.set(s.groupId, []);
    // Someone who joined after a lesson's day does not have to be marked for it.
    rosterOf.get(s.groupId).push({ id: s.id, since: s.createdAt ? tashkentDay(s.createdAt) : '' });
  }
  const roomByName = new Map(roomList.map((r) => [norm(r.name), r.id]));
  const roomIdOf = (s) => s.roomId || roomByName.get(norm(s.room)) || null;

  // Every lesson of every group (both timetables) with its parsed time,
  // so a teacher busy online can't be called free offline.
  const all = [];
  for (const g of allGroups) {
    for (const s of g.sessions || []) {
      const parsed = parseTimeRange(s.time);
      if (!parsed) continue;
      for (const day of sessionDays(s)) all.push({ group: g, day, ...parsed, room: s.room || '', roomId: roomIdOf(s), mode: modeOf(g) });
    }
  }

  // Lessons moved to a day of this week: they sit in the cell of that day and time (the usual time if none was given).
  const weekDates = new Set(DAYS.map((_, i) => addDays(now.monday, i)));
  const movedIn = [];
  for (const m of moveRows) {
    if (!weekDates.has(m.to)) continue;
    const g = allGroups.find((x) => x.id === m.groupId);
    if (!g || modeOf(g) !== mode) continue;
    let start = m.toStart; let end = m.toEnd;
    if (!start) {
      const fromDay = DAYS[(new Date(`${m.from}T00:00:00Z`).getUTCDay() + 6) % 7];
      const usual = (g.sessions || []).filter((s) => sessionDays(s).includes(fromDay)).map((s) => parseTimeRange(s.time)).find(Boolean);
      if (usual) { start = usual.start; end = usual.end; }
    }
    if (!start) continue;
    const day = DAYS[(new Date(`${m.to}T00:00:00Z`).getUTCDay() + 6) % 7];
    const sess = (g.sessions || [])[0];
    movedIn.push({ group: g, date: m.to, day, start, end, from: m.from, room: sess?.room || '' });
  }

  const pool = users.filter((u) => u.active && (u.teachingMode === 'both' || u.teachingMode === mode));
  const cells = {};
  for (const row of config.rows) {
    cells[row.id] = {};
    for (const day of config.days) {
      if (!row.days.includes(day)) continue;
      const here = all.filter((l) => l.day === day && overlaps(l.start, l.end, row.start, row.end));
      const lessonsHere = all.filter((l) => l.mode === mode && l.day === day && l.start === row.start && l.end === row.end);
      const busy = new Set(here.flatMap((l) => l.group.teacherIds || []));
      const free = pool.filter((u) => !busy.has(u.id));
      const usedRooms = new Set(here.filter((l) => l.mode === 'offline' && l.roomId).map((l) => l.roomId));

      // Dots are judged on this week's date for this weekday.
      const date = addDays(now.monday, DAY_INDEX[day]);

      cells[row.id][day] = {
        lessons: [...lessonsHere.map((l) => {
          const required = (rosterOf.get(l.group.id) || []).filter((r) => !r.since || r.since <= date).map((r) => r.id);
          const marked = required.length > 0 && attendanceMarked(l.group, date, required, allLessons);
          // this week's lesson went to another day: it shows as moved here
          const moved = moveRows.some((m) => m.groupId === l.group.id && m.from === date) && !marked;
          return {
            groupId: l.group.id, groupName: l.group.name, level: l.group.level || '', date, start: row.start, end: row.end,
            room: l.room, teachers: teachersOf(l.group, usersById),
            // 'done' | 'missing' | 'moved' | '' (see lessonDot)
            dot: lessonDot({ now, date, start: row.start, end: row.end, required: required.length, marked, missed: missRows.has(`${l.group.id}@${date}`), moved }),
          };
        }),
        // lessons moved onto this day (this week) at this time
        ...movedIn.filter((m) => m.day === day && m.date === date && m.start === row.start && m.end === row.end).map((m) => {
          const required = (rosterOf.get(m.group.id) || []).filter((r) => !r.since || r.since <= date).map((r) => r.id);
          const marked = required.length > 0 && attendanceMarked(m.group, date, required, allLessons);
          return {
            groupId: m.group.id, groupName: m.group.name, level: m.group.level || '', date, start: row.start, end: row.end, movedFrom: m.from,
            room: m.room, teachers: teachersOf(m.group, usersById),
            dot: lessonDot({ now, date, start: row.start, end: row.end, required: required.length, marked, missed: missRows.has(`${m.group.id}@${date}`) }),
          };
        })],
        freeTeachers: free.length,
        freeTeacherNames: free.map((u) => u.name),
        freeRooms: mode === 'offline' ? roomList.filter((r) => !usedRooms.has(r.id)).length : null,
      };
    }
  }

  // Lessons that exist on groups but sit on no row of their timetable.
  const unplaced = [];
  for (const g of allGroups) {
    const cfg = getConfig(modeOf(g));
    for (const s of g.sessions || []) {
      const parsed = parseTimeRange(s.time);
      const lost = sessionDays(s).filter((d) => !rowFor(cfg, parsed, d) || !cfg.days.includes(d));
      if (!lost.length) continue;
      unplaced.push({
        groupId: g.id, groupName: g.name, mode: modeOf(g), time: s.time || '', room: s.room || '', days: lost,
        reason: parsed ? 'no_row' : 'unreadable', suggestion: parsed || null,
      });
    }
  }
  const modeGroups = allGroups.filter((g) => modeOf(g) === mode);
  return {
    mode, config, today: now.date, weekStart: now.monday,
    // How many teachers count for this timetable at all (online/offline status set).
    poolSize: pool.length,
    cells,
    rooms: roomList,
    unplaced,
    notPlacedGroups: modeGroups.filter((g) => !(g.sessions || []).length).length,
    warnings: {
      groupsWithoutTeacher: modeGroups.filter((g) => !(g.teacherIds || []).length).length,
      teachersWithoutStatus: users.filter((u) => u.active && !u.teachingMode && (getRole(u.role)?.name === 'Teacher' || allGroups.some((g) => (g.teacherIds || []).includes(u.id)))).length,
    },
  };
}

function validateConfig(body) {
  const { days, rows } = body || {};
  if (!Array.isArray(days) || !days.length || days.some((d) => DAY_INDEX[d] === undefined)) return { error: 'Pick at least one valid day' };
  const dayList = DAYS.filter((d) => days.includes(d));
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) return { error: `Rows must be a list of at most ${MAX_ROWS}` };
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    if (!HHMM.test(r?.start || '') || !HHMM.test(r?.end || '')) return { error: 'Every row needs a start and end time like 14:00' };
    if (toMin(r.start) >= toMin(r.end)) return { error: `${r.start}–${r.end}: the end must be after the start` };
    if (!Array.isArray(r.days) || r.days.some((d) => DAY_INDEX[d] === undefined)) return { error: 'Row days are not valid' };
    const id = r.id && !seen.has(r.id) ? String(r.id).slice(0, 40) : randomUUID().slice(0, 8);
    seen.add(id);
    out.push({ id, start: r.start, end: r.end, days: DAYS.filter((d) => r.days.includes(d)) });
  }
  return { config: { days: dayList, rows: out } };
}

export function registerScheduleRoutes(app, { isScopedToOwnGroups, assignedGroupIds, canManageGroup }) {
  const guard = (req, res, next) => (hasPermission(req.auth.role, 'schedule') ? next() : res.status(403).json({ error: 'You do not have permission to do that' }));
  const gates = [requireAuth, guard];
  // A teacher (a role that only sees its own groups) reads the board through the lessons permission.
  const readGates = [requireAuth, (req, res, next) => (hasPermission(req.auth.role, 'schedule') || (isScopedToOwnGroups(req.auth) && hasPermission(req.auth.role, 'lessons')) ? next() : res.status(403).json({ error: 'You do not have permission to do that' }))];
  // Days, time rows, rooms and teachers' online/offline status are academy-wide,
  // so only roles that see every group may change them. A role limited to its
  // own groups still gets the board and can place lessons of its own groups.
  const setupGuard = (req, res, next) => (isScopedToOwnGroups(req.auth)
    ? res.status(403).json({ error: 'Only roles that see every group can change the timetable setup.' })
    : next());
  const setupGates = [requireAuth, guard, setupGuard];
  const modeParam = (req) => (MODES.includes(req.query.mode || req.body?.mode) ? (req.query.mode || req.body.mode) : 'offline');

  // ----- the board -----
  app.get('/api/schedule', ...readGates, (req, res) => {
    const data = buildSchedule(modeParam(req));
    data.view = isScopedToOwnGroups(req.auth) ? 'teacher' : 'admin';
    if (isScopedToOwnGroups(req.auth)) {
      // A scoped role only ever sees its own groups' lessons.
      const allowed = new Set(assignedGroupIds(req.auth.sub));
      for (const row of Object.values(data.cells)) for (const cell of Object.values(row)) cell.lessons = cell.lessons.filter((l) => allowed.has(l.groupId));
      data.unplaced = data.unplaced.filter((u) => allowed.has(u.groupId));
    }
    res.json(data);
  });

  // ----- days and time rows -----
  app.put('/api/schedule/config', ...setupGates, (req, res) => {
    const mode = modeParam(req);
    const v = validateConfig(req.body);
    if (v.error) return res.status(400).json({ error: v.error });
    const next = v.config;
    const old = getConfig(mode);
    const offGroups = inactiveGroupIds();
    const modeGroups = groups.list().filter((g) => modeOf(g) === mode && !offGroups.has(g.id));
    const placedIn = (row, day) => {
      const hits = [];
      for (const g of modeGroups) {
        for (const s of g.sessions || []) {
          if (!sessionDays(s).includes(day)) continue;
          const p = parseTimeRange(s.time);
          if (p && p.start === row.start && p.end === row.end) hits.push(g);
        }
      }
      return hits;
    };

    // Lessons must not be silently dropped: a removed row, or a day taken
    // off a row (or off the whole timetable), with lessons on it is refused.
    const blockers = [];
    for (const row of old.rows) {
      const kept = next.rows.find((r) => r.id === row.id);
      for (const day of row.days) {
        if (kept && kept.days.includes(day) && next.days.includes(day)) continue;
        for (const g of placedIn(row, day)) blockers.push({ groupId: g.id, groupName: g.name, day, time: timeText(row.start, row.end) });
      }
    }
    if (blockers.length) {
      return res.status(409).json({ error: `Lessons are placed on days or rows you are removing (${blockers.length}). Move them first.`, blockers });
    }

    // A row whose time changed takes its lessons with it.
    const moved = [];
    for (const row of old.rows) {
      const kept = next.rows.find((r) => r.id === row.id);
      if (kept && (kept.start !== row.start || kept.end !== row.end)) moved.push({ from: row, to: kept });
    }
    for (const g of modeGroups) {
      let changed = false;
      const sessions = (g.sessions || []).map((s) => {
        const p = parseTimeRange(s.time);
        const m = p && moved.find((x) => x.from.start === p.start && x.from.end === p.end);
        if (!m) return s;
        changed = true;
        return { ...s, time: timeText(m.to.start, m.to.end) };
      });
      if (changed) groups.update(g.id, { sessions });
    }
    saveConfig(mode, next);
    res.json(buildSchedule(mode));
  });

  // ----- placing / removing a lesson from a cell -----
  function findConflicts(group, day, row, roomId, ignoreSelf) {
    const out = [];
    const usersById = new Map(listUsers().map((u) => [u.id, u]));
    const offGroups = inactiveGroupIds();
    for (const g of groups.list()) {
      if (offGroups.has(g.id)) continue;
      for (const s of g.sessions || []) {
        const p = parseTimeRange(s.time);
        if (!p || !sessionDays(s).includes(day) || !overlaps(p.start, p.end, row.start, row.end)) continue;
        if (g.id === group.id) {
          if (!ignoreSelf) out.push({ type: 'group', groupName: g.name });
          continue;
        }
        const shared = (g.teacherIds || []).filter((id) => (group.teacherIds || []).includes(id));
        for (const id of shared) out.push({ type: 'teacher', teacherName: usersById.get(id)?.name || '', groupName: g.name });
        const rid = s.roomId || (rooms.list().find((r) => norm(r.name) === norm(s.room))?.id);
        if (roomId && rid === roomId && modeOf(g) === 'offline') out.push({ type: 'room', groupName: g.name, room: s.room });
      }
    }
    return out;
  }
  app.post('/api/schedule/place', ...gates, (req, res) => {
    const { groupId, day, rowId, roomId, force } = req.body || {};
    const group = groups.get(groupId);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const mode = modeOf(group);
    const config = getConfig(mode);
    const row = config.rows.find((r) => r.id === rowId);
    if (!row || !DAYS.includes(day) || !row.days.includes(day) || !config.days.includes(day)) return res.status(400).json({ error: 'That day and time are not on this timetable' });
    const roomList = rooms.list();
    let room = null;
    if (mode === 'offline' && roomList.length) {
      room = roomList.find((r) => r.id === roomId);
      if (!room) return res.status(400).json({ error: 'Pick a room for this lesson' });
    }
    const conflicts = findConflicts(group, day, row, room?.id || null, false);
    if (conflicts.some((c) => c.type === 'group')) return res.status(409).json({ error: 'This group already has a lesson at that time.', conflicts });
    if (conflicts.some((c) => c.type === 'room')) return res.status(409).json({ error: 'That room is already used at that time.', conflicts });
    if (conflicts.length && !force) return res.status(409).json({ error: 'A teacher of this group already has another lesson at that time.', conflicts, canForce: true });

    const text = timeText(row.start, row.end);
    const sessions = (group.sessions || []).map((s) => ({ ...s }));
    const same = sessions.find((s) => {
      const p = parseTimeRange(s.time);
      return p && p.start === row.start && p.end === row.end && (room ? (s.roomId === room.id || norm(s.room) === norm(room.name)) : !s.room);
    });
    if (same) {
      same.days = DAYS.filter((d) => sessionDays(same).includes(d) || d === day);
      same.time = text;
    } else {
      sessions.push({ days: [day], time: text, room: room?.name || '', ...(room ? { roomId: room.id } : {}) });
    }
    groups.update(group.id, { sessions });
    res.json({ ok: true });
  });

  app.post('/api/schedule/unplace', ...gates, (req, res) => {
    const { groupId, day, rowId } = req.body || {};
    const group = groups.get(groupId);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const row = getConfig(modeOf(group)).rows.find((r) => r.id === rowId);
    if (!row || !DAYS.includes(day)) return res.status(400).json({ error: 'That day and time are not on this timetable' });
    let removed = false;
    const sessions = [];
    for (const s of group.sessions || []) {
      const p = parseTimeRange(s.time);
      if (p && p.start === row.start && p.end === row.end && sessionDays(s).includes(day)) {
        removed = true;
        const days = sessionDays(s).filter((d) => d !== day);
        if (days.length) sessions.push({ ...s, days });
      } else sessions.push(s);
    }
    if (!removed) return res.status(404).json({ error: 'No such lesson in that cell' });
    groups.update(group.id, { sessions });
    res.json({ ok: true });
  });

  // Groups that can be placed in a cell: this timetable's groups that don't
  // already have a lesson overlapping it. Never-placed groups come first.
  app.get('/api/schedule/placeable', ...gates, (req, res) => {
    const mode = modeParam(req);
    const row = getConfig(mode).rows.find((r) => r.id === req.query.rowId);
    const day = req.query.day;
    if (!row || !DAYS.includes(day)) return res.status(400).json({ error: 'That day and time are not on this timetable' });
    const offGroups = inactiveGroupIds();
    let list = groups.list().filter((g) => modeOf(g) === mode && !offGroups.has(g.id));
    if (isScopedToOwnGroups(req.auth)) {
      const allowed = new Set(assignedGroupIds(req.auth.sub));
      list = list.filter((g) => allowed.has(g.id));
    }
    const usersById = new Map(listUsers().map((u) => [u.id, u]));
    const items = list.filter((g) => !(g.sessions || []).some((s) => {
      const p = parseTimeRange(s.time);
      return p && sessionDays(s).includes(day) && overlaps(p.start, p.end, row.start, row.end);
    })).map((g) => {
      let lessonsPerWeek = 0;
      for (const s of g.sessions || []) lessonsPerWeek += sessionDays(s).length;
      return { id: g.id, name: g.name, level: g.level || '', lessonsPerWeek, teachers: teachersOf(g, usersById).map((t) => t.name) };
    }).sort((a, b) => a.lessonsPerWeek - b.lessonsPerWeek || a.name.localeCompare(b.name));
    res.json({ items });
  });

  // ----- rooms (offline) -----
  const cleanName = (n) => String(n || '').trim().slice(0, 40);
  function roomUse(room) {
    return groups.list().filter((g) => (g.sessions || []).some((s) => s.roomId === room.id || norm(s.room) === norm(room.name)));
  }
  app.get('/api/schedule/rooms', ...setupGates, (_req, res) => {
    const list = rooms.list();
    const known = new Set(list.map((r) => norm(r.name)));
    const suggestions = new Set();
    for (const g of groups.list()) {
      if (modeOf(g) !== 'offline') continue;
      for (const s of g.sessions || []) if (s.room && !known.has(norm(s.room))) suggestions.add(String(s.room).trim());
    }
    res.json({ items: list.map((r) => ({ ...r, usedBy: roomUse(r).length })), suggestions: [...suggestions].sort() });
  });
  app.post('/api/schedule/rooms', ...setupGates, (req, res) => {
    const name = cleanName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Room name is required' });
    if (rooms.list().some((r) => norm(r.name) === norm(name))) return res.status(409).json({ error: 'A room with this name already exists' });
    res.status(201).json({ item: rooms.create({ name }) });
  });
  app.patch('/api/schedule/rooms/:id', ...setupGates, (req, res) => {
    const room = rooms.get(req.params.id);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const name = cleanName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Room name is required' });
    if (rooms.list().some((r) => r.id !== room.id && norm(r.name) === norm(name))) return res.status(409).json({ error: 'A room with this name already exists' });
    // Lessons keep pointing at the room: their text follows the new name.
    for (const g of roomUse(room)) {
      groups.update(g.id, { sessions: (g.sessions || []).map((s) => (s.roomId === room.id || norm(s.room) === norm(room.name) ? { ...s, room: name, roomId: room.id } : s)) });
    }
    res.json({ item: rooms.update(room.id, { name }) });
  });
  app.delete('/api/schedule/rooms/:id', ...setupGates, (req, res) => {
    const room = rooms.get(req.params.id);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const used = roomUse(room);
    if (used.length) return res.status(409).json({ error: `This room is used by ${used.length} group(s): ${used.map((g) => g.name).slice(0, 5).join(', ')}. Move them first.` });
    rooms.remove(room.id);
    res.status(204).end();
  });

  // ----- teachers' online / offline status -----
  app.get('/api/schedule/teachers', ...setupGates, (_req, res) => {
    const all = groups.list();
    const items = listUsers()
      .filter((u) => u.active && (getRole(u.role)?.name === 'Teacher' || u.teachingMode || all.some((g) => (g.teacherIds || []).includes(u.id))))
      .map((u) => ({ id: u.id, name: u.name, teachingMode: u.teachingMode || '', groups: all.filter((g) => (g.teacherIds || []).includes(u.id)).length }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ items });
  });
  app.put('/api/schedule/teachers/:id', ...setupGates, (req, res) => {
    const user = findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Account not found' });
    const mode = req.body?.teachingMode || '';
    if (mode && !TEACHING_MODES.includes(mode)) return res.status(400).json({ error: `teachingMode must be one of: ${TEACHING_MODES.join(', ')} or empty` });
    updateUser(user.id, { teachingMode: mode });
    res.json({ ok: true });
  });
}
