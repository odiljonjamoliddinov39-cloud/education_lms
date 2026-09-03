import path from 'node:path';
import { requireAuth, requireRole, signTelegramToken } from '../auth.js';
import { groups, lessons, homework } from '../entities.js';
import { findStudentByTelegramId, findStudentsByParentTelegramId } from '../invites.js';
import { validateInitData } from './validateInitData.js';
import { UPLOAD_DIR, upload, handleUploadError, buildFileMeta } from '../uploads.js';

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

function publicFile(f) {
  return { id: f.id, name: f.originalName, kind: f.kind, size: f.size };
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
      materials: (l.materials || []).map(publicFile),
      attended: l.attendance?.[student.id]?.present ?? null, // null = not marked yet
    }));
}

function homeworkForStudent(student) {
  return homework
    .list()
    .filter((h) => h.groupId === student.groupId)
    .map((h) => {
      const submission = h.submissions?.[student.id];
      return {
        id: h.id,
        title: h.title,
        assignedDate: h.assignedDate,
        dueDate: h.dueDate,
        attachments: (h.attachments || []).map(publicFile),
        submitted: Boolean(submission?.submitted),
        submittedAt: submission?.submittedAt || null,
        submissionFiles: (submission?.files || []).map(publicFile),
        comment: submission?.comment || '',
        commentedAt: submission?.commentedAt || null,
      };
    });
}

function sendFile(res, file) {
  if (!file) return res.status(404).json({ error: 'File not found' });
  res.download(path.join(UPLOAD_DIR, file.storedName), file.originalName);
}

// Appends an uploaded file to a student's submission for a homework
// assignment, marking it submitted (without disturbing an existing
// submittedAt or any teacher comment already on file). Returns the
// public-shaped submission for that student.
function addSubmissionFile(hw, studentId, file) {
  const submissions = { ...(hw.submissions || {}) };
  const current = submissions[studentId] || { submitted: false, submittedAt: null, files: [], comment: '', commentedAt: null };
  const next = {
    ...current,
    files: [...(current.files || []), buildFileMeta(file)],
    submitted: true,
    submittedAt: current.submittedAt || new Date().toISOString(),
  };
  submissions[studentId] = next;
  homework.update(hw.id, { submissions });
  return {
    submitted: next.submitted,
    submittedAt: next.submittedAt,
    submissionFiles: next.files.map(publicFile),
    comment: next.comment || '',
    commentedAt: next.commentedAt || null,
  };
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

  app.get('/api/telegram/parent/children/:studentId/lessons/:lessonId/materials/:fileId', requireAuth, requireRole('parent'), (req, res) => {
    const child = ownedChild(req, res);
    if (!child) return;
    const lesson = lessons.get(req.params.lessonId);
    if (!lesson || lesson.groupId !== child.groupId) return res.status(404).json({ error: 'Not found' });
    sendFile(res, lesson.materials?.find((f) => f.id === req.params.fileId));
  });

  app.get('/api/telegram/parent/children/:studentId/homework/:homeworkId/attachments/:fileId', requireAuth, requireRole('parent'), (req, res) => {
    const child = ownedChild(req, res);
    if (!child) return;
    const hw = homework.get(req.params.homeworkId);
    if (!hw || hw.groupId !== child.groupId) return res.status(404).json({ error: 'Not found' });
    sendFile(res, hw.attachments?.find((f) => f.id === req.params.fileId));
  });

  app.post(
    '/api/telegram/parent/children/:studentId/homework/:homeworkId/files',
    requireAuth, requireRole('parent'), upload.single('file'), handleUploadError,
    (req, res) => {
      const child = ownedChild(req, res);
      if (!child) return;
      const hw = homework.get(req.params.homeworkId);
      if (!hw || hw.groupId !== child.groupId) return res.status(404).json({ error: 'Not found' });
      if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });
      res.status(201).json({ item: addSubmissionFile(hw, child.id, req.file) });
    },
  );

  app.get('/api/telegram/parent/children/:studentId/homework/:homeworkId/files/:fileId', requireAuth, requireRole('parent'), (req, res) => {
    const child = ownedChild(req, res);
    if (!child) return;
    const hw = homework.get(req.params.homeworkId);
    if (!hw || hw.groupId !== child.groupId) return res.status(404).json({ error: 'Not found' });
    sendFile(res, hw.submissions?.[child.id]?.files?.find((f) => f.id === req.params.fileId));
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

  app.get('/api/telegram/student/lessons/:lessonId/materials/:fileId', requireAuth, requireRole('student'), (req, res) => {
    const student = selfStudent(req, res);
    if (!student) return;
    const lesson = lessons.get(req.params.lessonId);
    if (!lesson || lesson.groupId !== student.groupId) return res.status(404).json({ error: 'Not found' });
    sendFile(res, lesson.materials?.find((f) => f.id === req.params.fileId));
  });

  app.get('/api/telegram/student/homework/:homeworkId/attachments/:fileId', requireAuth, requireRole('student'), (req, res) => {
    const student = selfStudent(req, res);
    if (!student) return;
    const hw = homework.get(req.params.homeworkId);
    if (!hw || hw.groupId !== student.groupId) return res.status(404).json({ error: 'Not found' });
    sendFile(res, hw.attachments?.find((f) => f.id === req.params.fileId));
  });

  app.post(
    '/api/telegram/student/homework/:homeworkId/files',
    requireAuth, requireRole('student'), upload.single('file'), handleUploadError,
    (req, res) => {
      const student = selfStudent(req, res);
      if (!student) return;
      const hw = homework.get(req.params.homeworkId);
      if (!hw || hw.groupId !== student.groupId) return res.status(404).json({ error: 'Not found' });
      if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });
      res.status(201).json({ item: addSubmissionFile(hw, student.id, req.file) });
    },
  );

  app.get('/api/telegram/student/homework/:homeworkId/files/:fileId', requireAuth, requireRole('student'), (req, res) => {
    const student = selfStudent(req, res);
    if (!student) return;
    const hw = homework.get(req.params.homeworkId);
    if (!hw || hw.groupId !== student.groupId) return res.status(404).json({ error: 'Not found' });
    sendFile(res, hw.submissions?.[student.id]?.files?.find((f) => f.id === req.params.fileId));
  });
}
