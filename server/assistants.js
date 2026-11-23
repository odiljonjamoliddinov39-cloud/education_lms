import { requireAuth } from './auth.js';
import { hasPermission } from './roles.js';
import { findById, listUsers } from './store.js';
import { createCollection } from './collection.js';
import { groups, students, isArchived, isOnBreak } from './entities.js';
import { todayIso } from './payments.js';

// Assistant teacher. A group gets an assistant with their own days and hours; each of those days is a session.
// Sessions are separate from the group's lessons: they are not taken from the students' 12-lesson packages. The assistant (or the
// teacher) marks who came; the KPI is worked out from the sessions that were marked (see assistantReport in lessonKpi.js).
// A student can decline the assistant from a day on; declined students are not in the session's list and not paid for.
//
//   group.assistant = { staffId, since, blocks: [{ days: [0..6] (0 = Sunday), start: 'HH:MM', end: 'HH:MM' }] }
//   assistantAttendance rows: { id: sessionId, groupId, date, present: [studentId], by, at }
//   student.assistantDeclines = [{ from, to|null }]

const marks = createCollection('assistantAttendance');
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const tashkentDay = (iso) => new Date(Date.parse(iso) + 5 * 3600 * 1000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const monthEnd = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}`; };
const validDate = (d) => typeof d === 'string' && ISO_DATE.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

export const declinedOn = (student, date) => (student.assistantDeclines || []).some((d) => d.from <= date && (!d.to || date <= d.to));

// Every session of every group that has an assistant, from the day the assistant started to the end of the month asked for (default: this month).
export function assistantSessions({ groupId = null, assistantId = null, until = null } = {}) {
  const today = todayIso();
  const end = until || monthEnd(today.slice(0, 7));
  const saved = new Map(marks.list().map((m) => [m.id, m]));
  const out = [];
  for (const g of groups.list()) {
    const a = g.assistant;
    if (!a?.staffId || (groupId && g.id !== groupId) || (assistantId && a.staffId !== assistantId)) continue;
    const since = validDate(a.since) ? a.since : today.slice(0, 7) + '-01';
    for (const [bi, block] of (a.blocks || []).entries()) {
      for (let d = since; d <= end; d = addDays(d, 1)) {
        if (!block.days.includes(new Date(`${d}T00:00:00Z`).getUTCDay())) continue;
        const id = `A${g.id}@${d}#${bi}`;
        const m = saved.get(id);
        out.push({ id, groupId: g.id, groupName: g.name, date: d, assistantId: a.staffId, start: block.start, end: block.end, status: m ? 'held' : d < today ? 'missing' : d === today ? 'today' : 'pending', present: m ? m.present : [] });
      }
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.start.localeCompare(y.start));
}
// What the KPI sees: only the sessions that were marked.
export const heldAssistantSessions = () => assistantSessions().filter((s) => s.status === 'held');

// The students of a group a session may list on that date.
export function rosterOn(groupId, date) {
  return students.list().filter((s) => s.groupId === groupId && !isArchived(s) && !s.isTrial && !isOnBreak(s) && (!s.createdAt || tashkentDay(s.createdAt) <= date) && !declinedOn(s, date));
}

export const assistantMissed = (groupId) => assistantSessions({ groupId }).filter((s) => s.status === 'missing' && s.date >= `${todayIso().slice(0, 7)}-01`).length;

function validBlocks(raw) {
  if (!Array.isArray(raw) || raw.length > 7) return { error: 'Add from 1 to 7 time blocks' };
  const blocks = [];
  for (const b of raw) {
    const days = [...new Set((Array.isArray(b?.days) ? b.days : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
    if (!days.length) return { error: 'Pick at least one weekday in every block' };
    if (!HM.test(String(b.start)) || !HM.test(String(b.end)) || String(b.end) <= String(b.start)) return { error: 'The end time must be after the start time' };
    blocks.push({ days, start: String(b.start), end: String(b.end) });
  }
  return { blocks };
}

export function registerAssistantRoutes(app, { canManageGroup, isManager }) {
  const groupOf = (req, res) => {
    const g = groups.get(req.params.id);
    if (!g) { res.status(404).json({ error: 'Group not found' }); return null; }
    return g;
  };
  const canSee = (req, g) => hasPermission(req.auth.role, 'groups') || g.assistant?.staffId === req.auth.sub || canManageGroup(req, g.id);
  const view = (g, month) => {
    const today = todayIso();
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '') ? month : today.slice(0, 7);
    const a = g.assistant || null;
    const sessions = a ? assistantSessions({ groupId: g.id, until: monthEnd(m) }).filter((s) => s.date.startsWith(m)) : [];
    const roster = students.list().filter((s) => s.groupId === g.id && !isArchived(s) && !s.isTrial);
    return {
      month: m, today,
      assistant: a ? { staffId: a.staffId, name: findById(a.staffId)?.name || '', since: a.since, blocks: a.blocks } : null,
      sessions: sessions.map((s) => ({ ...s, students: rosterOn(g.id, s.date).map((x) => ({ id: x.id, name: x.name })) })),
      students: roster.map((s) => ({ id: s.id, name: s.name, declined: declinedOn(s, today), declines: s.assistantDeclines || [], onBreak: isOnBreak(s) })).sort((x, y) => x.name.localeCompare(y.name)),
    };
  };

  app.get('/api/groups/:id/assistant', requireAuth, (req, res) => {
    const g = groupOf(req, res); if (!g) return;
    if (!canSee(req, g)) return res.status(403).json({ error: 'You do not have permission to do that' });
    res.json(view(g, req.query.month));
  });

  app.put('/api/groups/:id/assistant', requireAuth, (req, res) => {
    const g = groupOf(req, res); if (!g) return;
    if (!hasPermission(req.auth.role, 'groups') && !isManager(req)) return res.status(403).json({ error: 'You do not have permission to do that' });
    const b = req.body || {};
    if (b.staffId === null || b.staffId === '') { groups.update(g.id, { assistant: null }); return res.json(view(groups.get(g.id), req.query.month)); }
    const person = listUsers().find((u) => u.id === b.staffId && u.active !== false);
    if (!person) return res.status(400).json({ error: 'Pick the assistant from the list' });
    if ((g.teacherIds || []).includes(person.id)) return res.status(400).json({ error: 'The group teacher cannot be their own assistant' });
    const v = validBlocks(b.blocks); if (v.error) return res.status(400).json({ error: v.error });
    const since = b.since ? String(b.since) : g.assistant?.since || todayIso();
    if (!validDate(since)) return res.status(400).json({ error: 'Enter a valid start day' });
    // another person from the same day: the earlier sessions stay with their own marks; counting starts again for students (loyalty)
    groups.update(g.id, { assistant: { staffId: person.id, since, blocks: v.blocks } });
    res.json(view(groups.get(g.id), req.query.month));
  });

  // Mark who came to a session. The assistant themself, the group's teacher, or the people who manage groups.
  app.post('/api/groups/:id/assistant-attendance/:sessionId', requireAuth, (req, res) => {
    const g = groupOf(req, res); if (!g) return;
    if (!canSee(req, g)) return res.status(403).json({ error: 'You do not have permission to do that' });
    const sessionId = decodeURIComponent(req.params.sessionId);
    const s = assistantSessions({ groupId: g.id }).find((x) => x.id === sessionId);
    if (!s) return res.status(404).json({ error: 'This session does not exist' });
    if (s.date > todayIso()) return res.status(409).json({ error: 'Attendance cannot be marked before the session day' });
    const ok = new Set(rosterOn(g.id, s.date).map((x) => x.id));
    const present = [...new Set(Array.isArray(req.body?.present) ? req.body.present.map(String) : [])];
    if (present.some((id) => !ok.has(id))) return res.status(400).json({ error: 'Some students are not in this session' });
    const row = { id: s.id, groupId: g.id, date: s.date, present, by: findById(req.auth.sub)?.name || '', at: new Date().toISOString() };
    const old = marks.list().find((m) => m.id === s.id);
    if (old) marks.update(old.id, row); else marks.create(row);
    res.json({ session: { ...s, status: 'held', present } });
  });

  // My sessions as an assistant, across groups (this month, plus any unmarked past ones).
  app.get('/api/assistant/mine', requireAuth, (req, res) => {
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : todayIso().slice(0, 7);
    const list = assistantSessions({ assistantId: req.auth.sub, until: monthEnd(month) }).filter((s) => s.date.startsWith(month) || s.status === 'missing');
    res.json({ month, today: todayIso(), sessions: list.map((s) => ({ ...s, students: rosterOn(s.groupId, s.date).map((x) => ({ id: x.id, name: x.name })) })) });
  });

  // A student leaves the assistant (from today) or comes back (the open period ends yesterday).
  app.post('/api/students/:id/assistant-decline', requireAuth, (req, res) => {
    const st = students.get(req.params.id);
    if (!st) return res.status(404).json({ error: 'Student not found' });
    const g = groups.get(st.groupId);
    if (!g?.assistant) return res.status(400).json({ error: 'This group has no assistant' });
    if (!(hasPermission(req.auth.role, 'students') || hasPermission(req.auth.role, 'groups') || canManageGroup(req, g.id) || isManager(req))) return res.status(403).json({ error: 'You do not have permission to do that' });
    const today = todayIso(); let list = [...(st.assistantDeclines || [])];
    const open = list.find((d) => !d.to);
    if (req.body?.decline === false || (req.body?.decline === undefined && open)) {
      // coming back the same day it was declined simply undoes it; later, the period ends yesterday
      if (open) { if (open.from >= today) list = list.filter((d) => d !== open); else open.to = addDays(today, -1); }
    } else if (!open) list.push({ from: today, to: null });
    students.update(st.id, { assistantDeclines: list });
    res.json({ declined: declinedOn({ assistantDeclines: list }, today), declines: list });
  });
}
