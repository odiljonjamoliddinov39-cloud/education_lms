import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

export const ROLES = ['administrator', 'sales_manager', 'teacher'];

function ensureFile() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(USERS_FILE)) writeFileSync(USERS_FILE, '[]', 'utf8');
}

function readAll() {
  ensureFile();
  const raw = readFileSync(USERS_FILE, 'utf8');
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeAll(users) {
  ensureFile();
  writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

export function listUsers() {
  return readAll();
}

export function findByEmail(email) {
  return readAll().find((u) => u.email.toLowerCase() === email.toLowerCase());
}

export function findById(id) {
  return readAll().find((u) => u.id === id);
}

export function createUser({ name, email, passwordHash, role }) {
  const users = readAll();
  const user = {
    id: randomUUID(),
    name,
    email,
    passwordHash,
    role,
    active: true,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  writeAll(users);
  return user;
}

export function updateUser(id, patch) {
  const users = readAll();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  users[idx] = { ...users[idx], ...patch };
  writeAll(users);
  return users[idx];
}

export function deleteUser(id) {
  const users = readAll();
  const next = users.filter((u) => u.id !== id);
  writeAll(next);
  return next.length !== users.length;
}

export function countAdmins() {
  return readAll().filter((u) => u.role === 'administrator' && u.active).length;
}
