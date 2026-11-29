import { createCollection } from './collection.js';
import { getSetting, setSetting } from './settings.js';

const roles = createCollection('roles');

// One toggle per section: a role either has full access (view + edit +
// delete) to that part of the app, or none. 'overview' isn't here since
// every staff role can see it.
export const SECTIONS = ['students', 'payments', 'schedule', 'admissions', 'groups', 'lessons', 'topics', 'lessonplans', 'homework', 'homeworkSupport', 'ratings', 'team', 'messages', 'events', 'finance'];

function emptyPermissions() {
  return Object.fromEntries(SECTIONS.map((s) => [s, false]));
}

export function normalizePermissions(input) {
  const perms = emptyPermissions();
  for (const section of SECTIONS) {
    if (input && typeof input === 'object') perms[section] = Boolean(input[section]);
  }
  return perms;
}

// Fixed IDs matching the role strings this app has always used, so an
// existing install's users.json (role: 'administrator' | 'sales_manager' |
// 'teacher') keeps working without any data migration.
export function seedDefaultRoles() {
  if (roles.list().length === 0) {
    roles.create({
      id: 'administrator', name: 'Administrator', locked: true, unscoped: true,
      permissions: Object.fromEntries(SECTIONS.map((s) => [s, true])),
    });
    roles.create({
      id: 'sales_manager', name: 'Sales Manager', locked: false, unscoped: true,
      permissions: normalizePermissions({ students: true, payments: true, schedule: true }),
    });
    roles.create({
      id: 'teacher', name: 'Teacher', locked: false,
      permissions: normalizePermissions({ lessons: true, topics: true, homework: true, ratings: true, messages: true }),
    });
    return;
  }

  // Migration for already-deployed installs: the locked administrator
  // role must always have every section on, even ones added after it was
  // first seeded (like 'ratings') — otherwise a newly introduced
  // permission silently locks admin out of their own new feature. Only
  // touches it if it still exists — once deleted (after being replaced
  // by another unscoped role), it must not be resurrected.
  const admin = roles.get('administrator');
  if (admin && (SECTIONS.some((s) => !admin.permissions?.[s]) || !admin.unscoped)) {
    roles.update('administrator', { permissions: Object.fromEntries(SECTIONS.map((s) => [s, true])), unscoped: true });
  }

  // Sales Manager's whole job is academy-wide enrollment/payment
  // visibility, not a personal subset of groups — unlike a Teacher who
  // might separately be granted the 'students' or 'groups' permission for
  // a narrower reason. Needed because holding either permission no longer
  // implies seeing everyone (see isScopedToOwnGroups in index.js) — only
  // an explicitly unscoped role does — and Sales Manager isn't assigned
  // as a teacher to any group, so without this it would suddenly see
  // nothing. Only touches it if it still exists, same as the admin sync
  // above.
  const salesManager = roles.get('sales_manager');
  if (salesManager && !salesManager.unscoped) {
    roles.update('sales_manager', { unscoped: true });
  }

  // Students' #homework posts from Telegram groups land in the Messages
  // chat, so the Teacher role needs that permission to read them — safe
  // now that conversations are scoped to a teacher's own groups. Applied
  // exactly once (tracked in settings) so an admin who later turns it
  // back off isn't overridden on every restart.
  if (!getSetting('migrationTeacherMessages')) {
    const teacher = roles.get('teacher');
    if (teacher && !teacher.permissions?.messages) {
      roles.update('teacher', { permissions: { ...teacher.permissions, messages: true } });
    }
    setSetting('migrationTeacherMessages', true);
  }

  // The payments/cash section is new: Sales Manager already handles
  // enrollment money, so it gets it once; an admin can turn it off later.
  if (!getSetting('migrationSalesPayments')) {
    const sm = roles.get('sales_manager');
    if (sm && !sm.permissions?.payments) {
      roles.update('sales_manager', { permissions: { ...sm.permissions, payments: true } });
    }
    setSetting('migrationSalesPayments', true);
  }

  // The lesson timetable board is for admin and manager: Sales Manager gets
  // it once (an admin can turn it off later), the way Payments was handled.
  if (!getSetting('migrationSalesSchedule')) {
    const sm = roles.get('sales_manager');
    if (sm && !sm.permissions?.schedule) {
      roles.update('sales_manager', { permissions: { ...sm.permissions, schedule: true } });
    }
    setSetting('migrationSalesSchedule', true);
  }

  // Everyone who works with students should see the timetable: every role that
  // has the Students permission gets the Lesson timetable permission, once. An
  // admin can still turn it off for a role afterwards. (A role that only sees
  // its own groups gets a read-only board of its own groups; changing the
  // timetable setup stays with roles that see every group.)
  if (!getSetting('migrationStudentsSchedule')) {
    for (const role of roles.list()) {
      if (role.permissions?.students && !role.permissions?.schedule) {
        roles.update(role.id, { permissions: { ...role.permissions, schedule: true } });
      }
    }
    setSetting('migrationStudentsSchedule', true);
  }
}

export function listRoles() {
  return roles.list();
}
export function getRole(id) {
  return roles.get(id);
}
export function createRole({ name, permissions, unscoped }) {
  // A new role with Students gets the timetable too, unless the caller says otherwise.
  const given = permissions && typeof permissions === 'object' ? { ...permissions } : permissions;
  if (given && given.students && given.schedule === undefined) given.schedule = true;
  return roles.create({ name, locked: false, unscoped: Boolean(unscoped), permissions: normalizePermissions(given) });
}
export function updateRole(id, patch) {
  return roles.update(id, patch);
}
export function deleteRole(id) {
  return roles.remove(id);
}
export function hasPermission(roleId, section) {
  return Boolean(roles.get(roleId)?.permissions?.[section]);
}
export function isUnscopedRole(roleId) {
  return Boolean(roles.get(roleId)?.unscoped);
}
export function countUnscopedRoles() {
  return roles.list().filter((r) => r.unscoped).length;
}
