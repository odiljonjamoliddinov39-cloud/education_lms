import { createCollection } from './collection.js';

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

export function countAdmins() {
  return users.list().filter((u) => u.role === 'administrator' && u.active).length;
}
