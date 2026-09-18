import bcrypt from 'bcryptjs';
import { createCollection } from './collection.js';
import { students } from './entities.js';
import { createNotification } from './notifications.js';

const parentAccounts = createCollection('parentAccounts');

// Unambiguous charset — no 0/O/1/I — since staff read this off-screen to
// hand it to a parent.
const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
function generatePassword(length = 10) {
  let out = '';
  for (let i = 0; i < length; i++) out += PASSWORD_CHARS[Math.floor(Math.random() * PASSWORD_CHARS.length)];
  return out;
}

export function findParentByEmail(email) {
  return parentAccounts.list().find((p) => p.email.toLowerCase() === email.toLowerCase()) || null;
}

export function getParentAccount(id) {
  return parentAccounts.get(id);
}

export function parentAccountForStudent(studentId) {
  return parentAccounts.list().find((p) => p.studentIds.includes(studentId)) || null;
}

export function studentsForParent(accountId) {
  const account = parentAccounts.get(accountId);
  if (!account) return [];
  return account.studentIds.map((id) => students.get(id)).filter(Boolean);
}

// Creates a new parent login the first time this email is used, or links
// an additional child to an already-existing one (a parent with two kids
// enrolled needs one login, not two) — a password is only generated on
// first creation, since regenerating it here would silently invalidate
// credentials the parent may already be using for their first child.
export function createOrLinkParentAccount(studentId, email, actorId = null) {
  const student = students.get(studentId);
  if (!student) return { ok: false, error: 'Student not found' };
  if (!email || !email.includes('@')) return { ok: false, error: 'A valid email is required' };

  const existing = findParentByEmail(email);
  if (existing) {
    if (existing.studentIds.includes(studentId)) {
      return { ok: true, account: existing, password: null, alreadyLinked: true };
    }
    const account = parentAccounts.update(existing.id, { studentIds: [...existing.studentIds, studentId] });
    return { ok: true, account, password: null };
  }

  const password = generatePassword();
  const passwordHash = bcrypt.hashSync(password, 10);
  const account = parentAccounts.create({ email, passwordHash, studentIds: [studentId] });
  createNotification({
    type: 'login_created',
    meta: { role: 'parent', studentId, studentName: student.name, email },
    actorId,
  });
  return { ok: true, account, password };
}

export function resetParentPassword(accountId) {
  const password = generatePassword();
  const passwordHash = bcrypt.hashSync(password, 10);
  const account = parentAccounts.update(accountId, { passwordHash });
  return { account, password };
}

export function verifyParentLogin(email, password) {
  const account = findParentByEmail(email);
  if (!account) return null;
  if (!bcrypt.compareSync(password, account.passwordHash)) return null;
  return account;
}

export function setParentTelegramChatId(accountId, chatId) {
  return parentAccounts.update(accountId, { telegramChatId: chatId });
}

export { generatePassword };
