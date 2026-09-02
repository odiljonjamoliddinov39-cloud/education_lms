import { createCollection } from './collection.js';
import { students } from './entities.js';

const invites = createCollection('invites');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I — easier to type correctly

function generateCode() {
  let code = '';
  for (let i = 0; i < 8; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

export function createInvite(studentId, role) {
  const student = students.get(studentId);
  if (!student) return { ok: false, error: 'Student not found' };
  if (role !== 'parent' && role !== 'student') return { ok: false, error: 'Role must be parent or student' };

  const row = invites.create({ code: generateCode(), studentId, role, used: false, usedAt: null, telegramUserId: null });
  return { ok: true, invite: row };
}

export function listInvitesFor(studentId) {
  return invites.list().filter((i) => i.studentId === studentId);
}

export function redeemInvite(code, telegramUserId) {
  const normalized = code.trim().toUpperCase();
  const invite = invites.list().find((i) => i.code === normalized);
  if (!invite) return { ok: false, error: 'Invite code not found' };
  if (invite.used) return { ok: false, error: 'This invite code has already been used' };

  const student = students.get(invite.studentId);
  if (!student) return { ok: false, error: "The student this code belongs to no longer exists" };

  const field = invite.role === 'parent' ? 'parentTelegramId' : 'studentTelegramId';
  students.update(student.id, { [field]: String(telegramUserId) });
  invites.update(invite.id, { used: true, usedAt: new Date().toISOString(), telegramUserId: String(telegramUserId) });

  return { ok: true, role: invite.role, studentId: student.id, studentName: student.name };
}

export function findStudentsByParentTelegramId(telegramUserId) {
  return students.list().filter((s) => s.parentTelegramId === String(telegramUserId));
}

export function findStudentByTelegramId(telegramUserId) {
  return students.list().find((s) => s.studentTelegramId === String(telegramUserId)) || null;
}
