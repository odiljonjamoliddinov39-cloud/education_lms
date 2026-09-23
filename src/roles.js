// Which sidebar pages a role can see, based on its permissions object
// (fetched from the backend's /api/roles, configurable from Team & Roles).
// 'overview' is universal — every staff role can see it. 'parents' rides
// on the 'students' permission since both pages edit the same student
// records under the hood.
const PAGE_PERMISSION = {
  overview: null,
  students: 'students',
  parents: 'students',
  groups: 'groups',
  lessons: 'lessons',
  homework: 'homework',
  // Ratings has no page of its own — it's marked per lesson, inline in the
  // Lessons roster, gated there directly by role.permissions.ratings.
  // Events itself is universal — every signed-in role can see and comment
  // on the announcement board — only *creating* one is gated, by the
  // 'events' permission, checked separately (not via canAccess) in
  // Events.jsx and on the backend.
  events: null,
  messages: 'messages',
  online: 'online',
  team: 'team',
  // Logs rides on 'team' too — same "server internals" trust level as
  // Utel/LMS API settings and role management, all on the Team page.
  logs: 'team',
};

const PAGE_ORDER = ['overview', 'students', 'groups', 'parents', 'lessons', 'homework', 'events', 'messages', 'online', 'team', 'logs'];

export function canAccess(role, pageKey) {
  const permission = PAGE_PERMISSION[pageKey];
  if (permission === undefined) return false;
  if (permission === null) return true;
  return Boolean(role?.permissions?.[permission]);
}

export function pagesFor(role) {
  return PAGE_ORDER.filter((page) => canAccess(role, page));
}

export function defaultPageFor(role) {
  return pagesFor(role)[0] ?? 'overview';
}
