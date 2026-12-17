import { listUsers } from './store.js';
import { isUnscopedRole } from './roles.js';
import { groups, students, inactiveGroupIds } from './entities.js';
import { createNotification } from './notifications.js';
import { getSetting, setSetting } from './settings.js';
import { sendMessage } from './telegram/bot.js';
import { bellItems } from './lessonBell.js';
import { clock } from './schedule.js';

// Who hears about what in the notification bar.
//   Administrator   every notification (the bell lists everything for that role; see listNotificationsFor).
//   Manager         any other full-access role: lessons that were cancelled or moved, and lessons that ended with the
//                   attendance still not marked.
//   Teacher         lessons of their own groups that were cancelled or moved (main teachers, support teachers, the group's
//                   assistant).
//   Student         a Telegram message from the bot when they are marked absent from a lesson.
const activeUsers = () => listUsers().filter((u) => u.active !== false);
export const managerIds = () => activeUsers().filter((u) => u.role !== 'administrator' && isUnscopedRole(u.role)).map((u) => u.id);
export function teacherIdsOf(group) {
  const ids = new Set([...(group?.teacherIds || []), ...(group?.supportTeacherIds || [])]);
  if (group?.assistant?.staffId) ids.add(group.assistant.staffId);
  const active = new Set(activeUsers().map((u) => u.id));
  return [...ids].filter((id) => active.has(id));
}

// A lesson was cancelled or moved to another day: managers and the group's teachers (administrators see it anyway).
export function notifyLessonChanged(kind, group, { from, to, start = '', end = '', actorId = null, by = '' }) {
  const userIds = [...new Set([...managerIds(), ...teacherIdsOf(group)])];
  return createNotification({
    type: kind === 'cancelled' ? 'lesson_cancelled' : 'lesson_moved',
    meta: { groupId: group.id, groupName: group.name, from, to, start, end, by },
    audience: 'users', userIds, actorId,
  });
}

// Students marked absent (newly: not already absent in the earlier save of this lesson): administrators get a notification and
// the student gets a message from the bot.
export function notifyAbsences(group, date, absentStudentIds, actorId = null) {
  for (const id of absentStudentIds) {
    const s = students.get(id);
    if (!s) continue;
    createNotification({
      type: 'student_absent',
      meta: { studentId: s.id, studentName: s.name, groupId: group.id, groupName: group.name, date },
      audience: 'users', userIds: [], actorId,
    });
    if (s.telegramChatId) {
      sendMessage(s.telegramChatId, `❗ Hurmatli ${s.name}, siz ${date} kuni "${group.name}" darsida qatnashmadingiz. Savollar bo'lsa, o'qituvchi yoki administratorga murojaat qiling.`);
    }
  }
}
// The students whose mark in `next` is absent and was not already absent in `before`.
export function newlyAbsent(before, next) {
  const was = (v) => (v && typeof v === 'object' ? v.present : v);
  return Object.entries(next || {}).filter(([id, v]) => was(v) === false && was((before || {})[id]) !== false).map(([id]) => id);
}

// A lesson today that has ended and still has no attendance: once for each group and day, to the managers (and the
// administrators). Only today's lessons count, so switching this on never floods the bell with old days.
const KEYS = 'lessonAlertKeys';
export function sweepUnmarkedLessons() {
  const now = clock();
  let keys = getSetting(KEYS);
  keys = keys && typeof keys === 'object' ? keys : {};
  let changed = false;
  const off = inactiveGroupIds();
  const userIds = managerIds();
  for (const i of bellItems({ all: true, userId: null, assignedGroupIds: [] }).items) {
    if (i.who !== 'lesson' || i.kind !== 'red' || i.date !== now.date || off.has(i.groupId)) continue;
    const key = `${i.groupId}@${i.date}`;
    if (keys[key]) continue;
    keys[key] = now.date; changed = true;
    createNotification({ type: 'attendance_missing', meta: { groupId: i.groupId, groupName: i.groupName, date: i.date, start: i.start, end: i.end }, audience: 'users', userIds });
  }
  const cutoff = new Date(Date.parse(`${now.date}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  for (const k of Object.keys(keys)) if (keys[k] < cutoff) { delete keys[k]; changed = true; }
  if (changed) setSetting(KEYS, keys);
}
