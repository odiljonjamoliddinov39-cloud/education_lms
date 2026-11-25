import { requireAuth } from './auth.js';
import { groups, inactiveGroupIds } from './entities.js';
import { lessonDays } from './payments.js';
import { clock, parseTimeRange, toMin, DAYS } from './schedule.js';
import { markedDates, missedDates, missedOn } from './attendance.js';
import { assistantSessions } from './assistants.js';

// The bell's lesson part: today's lessons are green while they run and red once they ended without attendance; past days
// without attendance stay red. The assistant's sessions follow the same rule. Teachers see their own groups (and the groups
// they assist), the people who manage everything see all.
//   kind: 'wait' (not started) | 'green' (running) | 'done' | 'red' (ended or past, not marked)
const pad = (n) => String(n).padStart(2, '0');
const hm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
// Old unmarked days would pile up for ever (hundreds in an older centre), so the bell only reminds about the last week;
// the rest stays in the group's attendance window.
export const BELL_DAYS = 7;
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const sessionDays = (s) => (Array.isArray(s.days) ? s.days : s.day ? [s.day] : []);

// The time of a group's lesson on a weekday (Mon..Sun), from the times it was typed with.
function timeOn(group, weekdayName) {
  for (const s of group.sessions || []) {
    if (!sessionDays(s).includes(weekdayName)) continue;
    const t = parseTimeRange(s.time);
    if (t) return t;
  }
  const any = (group.sessions || []).map((s) => parseTimeRange(s.time)).find(Boolean);
  return any || { start: '', end: '' };
}
const weekdayName = (date) => DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];

export function bellItems({ all, userId, assignedGroupIds }) {
  const now = clock();
  const since = addDays(now.date, -BELL_DAYS);
  const off = inactiveGroupIds();
  const mine = new Set(assignedGroupIds || []);
  const sess = assistantSessions();
  const asstGroups = new Set(sess.filter((s) => s.assistantId === userId).map((s) => s.groupId));
  const visible = (id) => all || mine.has(id) || asstGroups.has(id);
  const items = [];
  for (const g of groups.list()) {
    if (off.has(g.id) || !visible(g.id)) continue;
    if (!all && !mine.has(g.id)) continue; // a group only assisted shows its assistant sessions below
    const marked = markedDates(g.id);
    const days = lessonDays(g, now.date.slice(0, 7)).days;
    if (days.includes(now.date) && !missedOn(g.id).has(now.date)) {
      const t = timeOn(g, weekdayName(now.date));
      let kind;
      if (marked.has(now.date)) kind = 'done';
      else if (!t.start || now.minutes < toMin(t.start)) kind = 'wait';
      else if (now.minutes < toMin(t.end)) kind = 'green';
      else kind = 'red';
      items.push({ who: 'lesson', groupId: g.id, groupName: g.name, date: now.date, start: t.start, end: t.end, kind });
    }
    for (const d of missedDates(g).filter((x) => x >= since)) { const t = timeOn(g, weekdayName(d)); items.push({ who: 'lesson', groupId: g.id, groupName: g.name, date: d, start: t.start, end: t.end, kind: 'red' }); }
  }
  for (const s of sess) {
    if (off.has(s.groupId) || !(all || s.assistantId === userId)) continue;
    if (s.date > now.date || s.date < since) continue;
    let kind;
    if (s.status === 'held') kind = 'done';
    else if (s.date < now.date) kind = 'red';
    else if (now.minutes < toMin(s.start)) kind = 'wait';
    else if (now.minutes < toMin(s.end)) kind = 'green';
    else kind = 'red';
    if (s.date < now.date && kind === 'done') continue; // past, marked: nothing to say
    items.push({ who: 'assistant', groupId: s.groupId, groupName: s.groupName, date: s.date, start: s.start, end: s.end, kind });
  }
  const order = { red: 0, green: 1, wait: 2, done: 3 };
  return { today: now.date, now: hm(now.minutes), items: items.sort((a, b) => order[a.kind] - order[b.kind] || b.date.localeCompare(a.date) || a.start.localeCompare(b.start)) };
}

export function registerLessonBellRoute(app, { isScopedToOwnGroups, assignedGroupIds }) {
  app.get('/api/lesson-bell', requireAuth, (req, res) => {
    const all = !isScopedToOwnGroups(req.auth);
    res.json(bellItems({ all, userId: req.auth.sub, assignedGroupIds: all ? [] : assignedGroupIds(req.auth.sub) }));
  });
}
