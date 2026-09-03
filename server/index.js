import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import bcrypt from 'bcryptjs';
import { requireAuth, requireRole, signToken } from './auth.js';
import { ROLES, countAdmins, createUser, deleteUser, findByEmail, findById, listUsers, updateUser } from './store.js';
import { groups, students, lessons, homework } from './entities.js';
import { registerFileRoutes, UPLOAD_DIR } from './uploads.js';
import { unlinkSync } from 'node:fs';
import path from 'node:path';
import { createInvite, listInvitesFor } from './invites.js';
import { registerTelegramRoutes } from './telegram/routes.js';
import { startBot } from './telegram/bot.js';

function removeFilesFor(record, fieldName) {
  for (const file of record?.[fieldName] || []) {
    try {
      unlinkSync(path.join(UPLOAD_DIR, file.storedName));
    } catch {
      // Already gone — nothing to clean up.
    }
  }
}

const PORT = process.env.PORT || 4000;
const app = express();

// Comma-separated list of allowed origins in production (the dashboard on
// Vercel, the Mini App on Railway). Left unset, everything is allowed —
// convenient for local dev, but set this once the frontends are deployed.
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : {}));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true }));

function publicUser(u) {
  const { passwordHash, ...rest } = u;
  return rest;
}

// ---------- Seed a default administrator on first boot ----------
// This is the only account (and the only data) a fresh install ever gets —
// no sample students, groups, lessons, or homework. Everything else is
// created for real, by a real administrator, from an empty state.
const DEFAULT_ADMIN = { name: 'Administrator', email: 'admin@launchdeck.local', password: 'admin123' };
if (listUsers().length === 0) {
  const passwordHash = bcrypt.hashSync(DEFAULT_ADMIN.password, 10);
  createUser({ name: DEFAULT_ADMIN.name, email: DEFAULT_ADMIN.email, passwordHash, role: 'administrator' });
  console.log('No accounts found — seeded a default administrator:');
  console.log(`  email:    ${DEFAULT_ADMIN.email}`);
  console.log(`  password: ${DEFAULT_ADMIN.password}`);
  console.log('  (sign in, then create real accounts and change this one)');
}

// ---------- Auth ----------
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  const user = findByEmail(email);
  if (!user || !user.active || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  const token = signToken(user);
  res.json({ token, user: publicUser(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = findById(req.auth.sub);
  if (!user || !user.active) return res.status(401).json({ error: 'Session no longer valid' });
  res.json({ user: publicUser(user) });
});

// ---------- Account management (administrator only) ----------
app.get('/api/users', requireAuth, requireRole('administrator'), (req, res) => {
  res.json({ users: listUsers().map(publicUser) });
});

app.post('/api/users', requireAuth, requireRole('administrator'), (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Name, email, password, and role are all required' });
  }
  if (!ROLES.includes(role)) return res.status(400).json({ error: `Role must be one of: ${ROLES.join(', ')}` });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (findByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });

  const passwordHash = bcrypt.hashSync(password, 10);
  const user = createUser({ name, email, passwordHash, role });
  res.status(201).json({ user: publicUser(user) });
});

app.patch('/api/users/:id', requireAuth, requireRole('administrator'), (req, res) => {
  const target = findById(req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });

  const { name, role, active, password } = req.body || {};
  const patch = {};
  if (name !== undefined) patch.name = name;
  if (role !== undefined) {
    if (!ROLES.includes(role)) return res.status(400).json({ error: `Role must be one of: ${ROLES.join(', ')}` });
    patch.role = role;
  }
  if (active !== undefined) patch.active = Boolean(active);
  if (password) {
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    patch.passwordHash = bcrypt.hashSync(password, 10);
  }

  const demotesOrDeactivatesLastAdmin =
    target.role === 'administrator' &&
    ((patch.role && patch.role !== 'administrator') || patch.active === false) &&
    countAdmins() <= 1;
  if (demotesOrDeactivatesLastAdmin) {
    return res.status(400).json({ error: 'Cannot remove the last remaining administrator' });
  }

  const updated = updateUser(req.params.id, patch);
  res.json({ user: publicUser(updated) });
});

app.delete('/api/users/:id', requireAuth, requireRole('administrator'), (req, res) => {
  const target = findById(req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });
  if (target.id === req.auth.sub) return res.status(400).json({ error: 'You cannot delete your own account' });
  if (target.role === 'administrator' && countAdmins() <= 1) {
    return res.status(400).json({ error: 'Cannot remove the last remaining administrator' });
  }
  deleteUser(req.params.id);
  res.status(204).end();
});

const PAYMENT_STATUSES = ['paid', 'pending', 'overdue'];

function requireGroup(groupId, res) {
  if (!groupId) {
    res.status(400).json({ error: 'groupId is required' });
    return null;
  }
  const group = groups.get(groupId);
  if (!group) {
    res.status(400).json({ error: 'That group does not exist' });
    return null;
  }
  return group;
}

function withStudentCount(group) {
  return { ...group, studentCount: students.list().filter((s) => s.groupId === group.id).length };
}

// ---------- Groups (read: any signed-in role · write: administrator) ----------
app.get('/api/groups', requireAuth, (req, res) => {
  res.json({ items: groups.list().map(withStudentCount) });
});

app.post('/api/groups', requireAuth, requireRole('administrator'), (req, res) => {
  const { name, level, instructor, sessions } = req.body || {};
  if (!name || !level || !instructor) return res.status(400).json({ error: 'Name, level, and instructor are required' });
  const row = groups.create({ name, level, instructor, sessions: Array.isArray(sessions) ? sessions : [] });
  res.status(201).json({ item: withStudentCount(row) });
});

app.patch('/api/groups/:id', requireAuth, requireRole('administrator'), (req, res) => {
  if (!groups.get(req.params.id)) return res.status(404).json({ error: 'Group not found' });
  const { name, level, instructor, sessions } = req.body || {};
  const patch = {};
  if (name !== undefined) patch.name = name;
  if (level !== undefined) patch.level = level;
  if (instructor !== undefined) patch.instructor = instructor;
  if (sessions !== undefined) patch.sessions = Array.isArray(sessions) ? sessions : [];
  res.json({ item: withStudentCount(groups.update(req.params.id, patch)) });
});

app.delete('/api/groups/:id', requireAuth, requireRole('administrator'), (req, res) => {
  if (!groups.get(req.params.id)) return res.status(404).json({ error: 'Group not found' });

  const counts = {
    students: students.list().filter((s) => s.groupId === req.params.id).length,
    lessons: lessons.list().filter((l) => l.groupId === req.params.id).length,
    homework: homework.list().filter((h) => h.groupId === req.params.id).length,
  };
  if (counts.students || counts.lessons || counts.homework) {
    const parts = [];
    if (counts.students) parts.push(`${counts.students} student${counts.students === 1 ? '' : 's'}`);
    if (counts.lessons) parts.push(`${counts.lessons} lesson${counts.lessons === 1 ? '' : 's'}`);
    if (counts.homework) parts.push(`${counts.homework} homework assignment${counts.homework === 1 ? '' : 's'}`);
    return res.status(400).json({ error: `Cannot delete: still has ${parts.join(', ')} assigned to it` });
  }
  groups.remove(req.params.id);
  res.status(204).end();
});

// ---------- Students & payments ----------
// Read is open to any signed-in role — teachers need the roster to monitor
// homework/lessons for their groups. Writes stay scoped to administrator +
// sales_manager, since payment/enrollment data is their domain.
app.get('/api/students', requireAuth, (req, res) => {
  res.json({ items: students.list() });
});

app.post('/api/students', requireAuth, requireRole('administrator', 'sales_manager'), (req, res) => {
  const { name, groupId, paymentStatus, amountDue, dueDate, parentName, parentRelation, parentPhone, parentEmail, lastContact } = req.body || {};
  if (!name || !groupId) return res.status(400).json({ error: 'Name and group are required' });
  if (!requireGroup(groupId, res)) return;
  if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus)) {
    return res.status(400).json({ error: `paymentStatus must be one of: ${PAYMENT_STATUSES.join(', ')}` });
  }
  const row = students.create({
    name,
    groupId,
    paymentStatus: paymentStatus || 'pending',
    amountDue: Number(amountDue) || 0,
    dueDate: dueDate || '',
    parentName: parentName || '',
    parentRelation: parentRelation || '',
    parentPhone: parentPhone || '',
    parentEmail: parentEmail || '',
    lastContact: lastContact || '',
  });
  res.status(201).json({ item: row });
});

app.patch('/api/students/:id', requireAuth, requireRole('administrator', 'sales_manager'), (req, res) => {
  if (!students.get(req.params.id)) return res.status(404).json({ error: 'Student not found' });
  const fields = ['name', 'groupId', 'paymentStatus', 'amountDue', 'dueDate', 'parentName', 'parentRelation', 'parentPhone', 'parentEmail', 'lastContact'];
  const patch = {};
  for (const f of fields) if (req.body?.[f] !== undefined) patch[f] = req.body[f];
  if (patch.groupId && !requireGroup(patch.groupId, res)) return;
  if (patch.paymentStatus && !PAYMENT_STATUSES.includes(patch.paymentStatus)) {
    return res.status(400).json({ error: `paymentStatus must be one of: ${PAYMENT_STATUSES.join(', ')}` });
  }
  if (patch.amountDue !== undefined) patch.amountDue = Number(patch.amountDue) || 0;
  res.json({ item: students.update(req.params.id, patch) });
});

app.delete('/api/students/:id', requireAuth, requireRole('administrator', 'sales_manager'), (req, res) => {
  if (!students.get(req.params.id)) return res.status(404).json({ error: 'Student not found' });
  students.remove(req.params.id);
  res.status(204).end();
});

// ---------- Telegram account-linking invites (administrator + sales_manager) ----------
app.get('/api/students/:id/invites', requireAuth, requireRole('administrator', 'sales_manager'), (req, res) => {
  if (!students.get(req.params.id)) return res.status(404).json({ error: 'Student not found' });
  res.json({ items: listInvitesFor(req.params.id) });
});

app.post('/api/students/:id/invites', requireAuth, requireRole('administrator', 'sales_manager'), (req, res) => {
  const { role } = req.body || {};
  const result = createInvite(req.params.id, role);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.status(201).json({ invite: result.invite });
});

// ---------- Lessons & materials (read/write: administrator + teacher) ----------
app.get('/api/lessons', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  res.json({ items: lessons.list() });
});

app.post('/api/lessons', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  const { date, topic, groupId, status } = req.body || {};
  if (!date || !topic || !groupId) return res.status(400).json({ error: 'Date, topic, and group are required' });
  if (!requireGroup(groupId, res)) return;
  const row = lessons.create({ date, topic, groupId, materials: [], attendance: {}, status: status === 'published' ? 'published' : 'draft' });
  res.status(201).json({ item: row });
});

app.patch('/api/lessons/:id', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  if (!lessons.get(req.params.id)) return res.status(404).json({ error: 'Lesson not found' });
  const { date, topic, groupId, status } = req.body || {};
  const patch = {};
  if (date !== undefined) patch.date = date;
  if (topic !== undefined) patch.topic = topic;
  if (groupId !== undefined) {
    if (!requireGroup(groupId, res)) return;
    patch.groupId = groupId;
  }
  if (status !== undefined) patch.status = status === 'published' ? 'published' : 'draft';
  res.json({ item: lessons.update(req.params.id, patch) });
});

app.delete('/api/lessons/:id', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  const record = lessons.get(req.params.id);
  if (!record) return res.status(404).json({ error: 'Lesson not found' });
  removeFilesFor(record, 'materials');
  lessons.remove(req.params.id);
  res.status(204).end();
});

registerFileRoutes(app, { basePath: 'lessons', collection: lessons, fieldName: 'materials', roles: ['administrator', 'teacher'] });

app.patch('/api/lessons/:id/attendance/:studentId', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  const lesson = lessons.get(req.params.id);
  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });
  if (!students.get(req.params.studentId)) return res.status(404).json({ error: 'Student not found' });

  const attendance = { ...(lesson.attendance || {}) };
  const present = Boolean(req.body?.present);
  attendance[req.params.studentId] = { present, markedAt: new Date().toISOString() };

  res.json({ item: lessons.update(req.params.id, { attendance }) });
});

// ---------- Homework & submissions (read/write: administrator + teacher) ----------
app.get('/api/homework', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  res.json({ items: homework.list() });
});

app.post('/api/homework', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  const { title, groupId, assignedDate, dueDate } = req.body || {};
  if (!title || !groupId || !assignedDate || !dueDate) {
    return res.status(400).json({ error: 'Title, group, assigned date, and due date are required' });
  }
  if (!requireGroup(groupId, res)) return;
  const row = homework.create({ title, groupId, assignedDate, dueDate, submissions: {}, attachments: [] });
  res.status(201).json({ item: row });
});

app.patch('/api/homework/:id', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  if (!homework.get(req.params.id)) return res.status(404).json({ error: 'Assignment not found' });
  const { title, groupId, assignedDate, dueDate } = req.body || {};
  const patch = {};
  if (title !== undefined) patch.title = title;
  if (assignedDate !== undefined) patch.assignedDate = assignedDate;
  if (dueDate !== undefined) patch.dueDate = dueDate;
  if (groupId !== undefined) {
    if (!requireGroup(groupId, res)) return;
    patch.groupId = groupId;
  }
  res.json({ item: homework.update(req.params.id, patch) });
});

app.delete('/api/homework/:id', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  const record = homework.get(req.params.id);
  if (!record) return res.status(404).json({ error: 'Assignment not found' });
  removeFilesFor(record, 'attachments');
  homework.remove(req.params.id);
  res.status(204).end();
});

app.patch('/api/homework/:id/submissions/:studentId', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  const hw = homework.get(req.params.id);
  if (!hw) return res.status(404).json({ error: 'Assignment not found' });
  if (!students.get(req.params.studentId)) return res.status(404).json({ error: 'Student not found' });

  const submissions = { ...(hw.submissions || {}) };
  const current = submissions[req.params.studentId] || { submitted: false, submittedAt: null, files: [], comment: '', commentedAt: null };
  const next = { ...current };

  if (req.body?.submitted !== undefined) {
    const submitted = Boolean(req.body.submitted);
    next.submitted = submitted;
    next.submittedAt = submitted ? (current.submittedAt || new Date().toISOString()) : null;
  }
  if (req.body?.comment !== undefined) {
    next.comment = String(req.body.comment);
    next.commentedAt = new Date().toISOString();
  }

  submissions[req.params.studentId] = next;
  res.json({ item: homework.update(req.params.id, { submissions }) });
});

// Download a file the student/parent uploaded for their submission (teacher review).
app.get('/api/homework/:id/submissions/:studentId/files/:fileId', requireAuth, requireRole('administrator', 'teacher'), (req, res) => {
  const hw = homework.get(req.params.id);
  const file = hw?.submissions?.[req.params.studentId]?.files?.find((f) => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });
  res.download(path.join(UPLOAD_DIR, file.storedName), file.originalName);
});

registerFileRoutes(app, { basePath: 'homework', collection: homework, fieldName: 'attachments', roles: ['administrator', 'teacher'] });

registerTelegramRoutes(app);

// Must run before app.listen so the webhook route (if the bot ends up in
// webhook mode) exists before Telegram can hit it.
startBot(app);

app.listen(PORT, () => {
  console.log(`Launch Deck API listening on http://localhost:${PORT}`);
});
