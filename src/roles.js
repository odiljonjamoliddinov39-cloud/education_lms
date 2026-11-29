// Which sidebar pages a role can see, based on its permissions object
// (fetched from the backend's /api/roles, configurable from Team & Roles).
// 'overview' is universal — every staff role can see it.
const PAGE_PERMISSION = {
  overview: null,
  students: 'students',
  tariffs: 'payments',
  finance: 'finance',
  // A person's own report: shown to everyone listed in the Finance report (granted per person, not per role).
  myreport: 'report',
  groups: 'groups',
  lessons: 'lessons',
  topics: 'topics',
  lessonplans: 'lessonplans',
  // Homework opens for the full permission or for the support-teacher one (the backend limits it to the groups the user assists).
  homework: ['homework', 'homeworkSupport'],
  // Ratings has no page of its own — it's marked per lesson, inline in the
  // Lessons roster, gated there directly by role.permissions.ratings.
  // Events itself is universal — every signed-in role can see and comment
  // on the announcement board — only *creating* one is gated, by the
  // 'events' permission, checked separately (not via canAccess) in
  // Events.jsx and on the backend.
  events: null,
  messages: 'messages',
  team: 'team',
  // Logs rides on 'team' too — same "server internals" trust level as
  // Utel settings and role management, all on the Team page.
  logs: 'team',
};

const PAGE_ORDER = ['overview', 'students', 'tariffs', 'finance', 'myreport', 'groups', 'lessons', 'topics', 'lessonplans', 'homework', 'events', 'messages', 'team', 'logs'];

export function canAccess(role, pageKey) {
  const permission = PAGE_PERMISSION[pageKey];
  if (permission === undefined) return false;
  if (permission === null) return true;
  const list = Array.isArray(permission) ? permission : [permission];
  return list.some((p) => Boolean(role?.permissions?.[p]));
}

export function pagesFor(role) {
  return PAGE_ORDER.filter((page) => canAccess(role, page));
}

export function defaultPageFor(role) {
  return pagesFor(role)[0] ?? 'overview';
}
