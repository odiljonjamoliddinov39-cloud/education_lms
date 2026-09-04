import { createCollection } from './collection.js';

const roles = createCollection('roles');

// One toggle per section: a role either has full access (view + edit +
// delete) to that part of the app, or none. 'overview' isn't here since
// every staff role can see it.
export const SECTIONS = ['students', 'groups', 'lessons', 'homework', 'team'];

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
  if (roles.list().length > 0) return;
  roles.create({
    id: 'administrator', name: 'Administrator', locked: true,
    permissions: { students: true, groups: true, lessons: true, homework: true, team: true },
  });
  roles.create({
    id: 'sales_manager', name: 'Sales Manager', locked: false,
    permissions: { students: true, groups: false, lessons: false, homework: false, team: false },
  });
  roles.create({
    id: 'teacher', name: 'Teacher', locked: false,
    permissions: { students: false, groups: false, lessons: true, homework: true, team: false },
  });
}

export function listRoles() {
  return roles.list();
}
export function getRole(id) {
  return roles.get(id);
}
export function createRole({ name, permissions }) {
  return roles.create({ name, locked: false, permissions: normalizePermissions(permissions) });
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
