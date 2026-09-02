import { requireAuth, requireRole, signTelegramToken } from '../auth.js';
import { groups, lessons, homework } from '../entities.js';
import { findStudentByTelegramId, findStudentsByParentTelegramId } from '../invites.js';
import { validateInitData } from './validateInitData.js';

function publicStudent(s) {
  const group = groups.get(s.groupId);
  return {
    id: s.id,
    name: s.name,
    groupId: s.groupId,
    groupName: group?.name || null,
    groupLevel: group?.level || null,
    paymentStatus: s.paymentStatus,
    amountDue: s.amountDue,
    dueDate: s.dueDate,
  };
}

function lessonsForStudent(student) {
  return lessons
    .list()
    .filter((l) => l.groupId === student.groupId)
    .map((l) => ({
      id: l.id,
      date: l.date,
      topic: l.topic,
      status: l.status,
      materialCount: l.materials?.length || 0,
      attended: l.attendance?.[student.id]?.present ?? null, // null = not marked yet
    }));
}

function homeworkForStudent(student) {
  return homework
    .list()
    .filter((h) => h.groupId === student.groupId)
    .map((h) => ({
      id: h.id,
      title: h.title,
      assignedDate: h.assignedDate,
      dueDate: h.dueDate,
      submitted: Boolean(h.submissions?.[student.id]?.submitted),
      submittedAt: h.submissions?.[student.id]?.submittedAt || null,
    }));
}

export function registerTelegramRoutes(app) {
  // ---------- Auth: exchange Telegram Mini App initData for our own JWT ----------
  app.post('/api/telegram/auth', (req, res) => {
    const { initData } = req.body || {};
    const result = validateInitData(initData, process.env.TELEGRAM_BOT_TOKEN);
    if (!result.ok) return res.status(401).json({ error: result.error });

    const telegramId = String(result.user.id);
    const asStudent = findStudentByTelegramId(telegramId);
    if (asStudent) {
      const token = signTelegramToken({ telegramId, role: 'student' });
      return res.json({ token, role: 'student', profile: publicStudent(asStudent) });
    }

    const children = findStudentsByParentTelegramId(telegramId);
    if (children.length > 0) {
      const token = signTelegramToken({ telegramId, role: 'parent' });
      return res.json({ token, role: 'parent', profile: { childCount: children.length } });
    }

    res.status(404).json({
      error: 'This Telegram account is not linked yet. Ask your academy for an invite code, then send /start CODE to the bot.',
    });
  });

  // ---------- Parent ----------
  app.get('/api/telegram/parent/children', requireAuth, requireRole('parent'), (req, res) => {
    const kids = findStudentsByParentTelegramId(req.auth.telegramId).map(publicStudent);
    res.json({ items: kids });
  });

  function ownedChild(req, res) {
    const kids = findStudentsByParentTelegramId(req.auth.telegramId);
    const child = kids.find((s) => s.id === req.params.studentId);
    if (!child) {
      res.status(404).json({ error: 'Not found' });
      return null;
    }
    return child;
  }

  app.get('/api/telegram/parent/children/:studentId/lessons', requireAuth, requireRole('parent'), (req, res) => {
    const child = ownedChild(req, res);
    if (!child) return;
    res.json({ items: lessonsForStudent(child) });
  });

  app.get('/api/telegram/parent/children/:studentId/homework', requireAuth, requireRole('parent'), (req, res) => {
    const child = ownedChild(req, res);
    if (!child) return;
    res.json({ items: homeworkForStudent(child) });
  });

  // ---------- Student ----------
  function selfStudent(req, res) {
    const student = findStudentByTelegramId(req.auth.telegramId);
    if (!student) {
      res.status(404).json({ error: 'Not found' });
      return null;
    }
    return student;
  }

  app.get('/api/telegram/student/me', requireAuth, requireRole('student'), (req, res) => {
    const student = selfStudent(req, res);
    if (!student) return;
    res.json({ profile: publicStudent(student) });
  });

  app.get('/api/telegram/student/lessons', requireAuth, requireRole('student'), (req, res) => {
    const student = selfStudent(req, res);
    if (!student) return;
    res.json({ items: lessonsForStudent(student) });
  });

  app.get('/api/telegram/student/homework', requireAuth, requireRole('student'), (req, res) => {
    const student = selfStudent(req, res);
    if (!student) return;
    res.json({ items: homeworkForStudent(student) });
  });
}
