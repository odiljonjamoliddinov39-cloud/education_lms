import { createCollection } from './collection.js';
import { getRole } from './roles.js';

const users = createCollection('users');

export function listUsers() {
  return users.list();
}

export function findByEmail(email) {
  return users.list().find((u) => u.email.toLowerCase() === email.toLowerCase());
}

export function findById(id) {
  return users.get(id);
}

export function createUser({ name, email, passwordHash, role }) {
  return users.create({ name, email, passwordHash, role, active: true });
}

export function updateUser(id, patch) {
  return users.update(id, patch);
}

export function deleteUser(id) {
  return users.remove(id);
}

// Counts active accounts whose role has unscoped (full, cross-group)
// access — used to stop the last such account from being demoted,
// deactivated, or deleted, which would leave nobody with system-wide
// access. Not tied to the 'administrator' role id specifically, since a
// role with `unscoped: true` can be renamed or replaced by a new one.
export function countUnscopedActive() {
  return users.list().filter((u) => u.active && getRole(u.role)?.unscoped).length;
}
