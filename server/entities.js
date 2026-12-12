import { createCollection } from './collection.js';

export const groups = createCollection('groups');
export const students = createCollection('students');
export const lessons = createCollection('lessons');
export const topics = createCollection('topics');
export const homework = createCollection('homework');
// Every join/decline/removal/reactivation decision the Telegram
// group-access job and bot handler make — see telegram/accessControl.js.
export const tgAccessLog = createCollection('tg_access_log');

// A student who left (or a trial student who didn't join) is archived, not
// deleted: hidden from rosters and sweeps, kept with their money history.
export const isArchived = (s) => s?.status === 'archived';

// A student can be learning (the default) or on a break. A student on a break
// carries no debt: no account is worked out, nothing is chased, no payment is
// taken, and they do not count in the Overview money figures. Still enrolled.
export const STUDY_STATUSES = ['learning', 'break'];
export const isOnBreak = (s) => s?.studyStatus === 'break';

// A group can be switched off, and given dates it is active between. While it is
// not active (switch off, before its start date, after its end date) the system
// acts as if it were not there: its students, lessons, homework and payments are
// left out of every list, count and total, and no reminders go out for it.
// Dates are Tashkent calendar days, like everything else here.
const tashkentToday = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
export function groupStatus(group, today = tashkentToday()) {
  if (!group) return { active: true, reason: '' };
  if (group.enabled === false) return { active: false, reason: 'off' };
  if (group.activeFrom && today < group.activeFrom) return { active: false, reason: 'not_started' };
  if (group.activeTo && today > group.activeTo) return { active: false, reason: 'ended' };
  return { active: true, reason: '' };
}
export const isGroupActive = (group) => groupStatus(group).active;
export function inactiveGroupIds() {
  const today = tashkentToday();
  return new Set(groups.list().filter((g) => !groupStatus(g, today).active).map((g) => g.id));
}

// One student's mark in a lesson's attendance: stored as { present, markedAt } (older rows: a plain boolean).
// true = came, false = absent, undefined = not marked for this student.
export function presentOf(mark) {
  if (mark === true || mark === false) return mark;
  if (mark && typeof mark === 'object' && typeof mark.present === 'boolean') return mark.present;
  return undefined;
}
