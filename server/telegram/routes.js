import path from 'node:path';
import bcrypt from 'bcryptjs';
import { requireAuth, requireRole, signPortalToken } from '../auth.js';
import { groups, students, lessons, homework } from '../entities.js';
import { getParentAccount, studentsForParent, verifyParentLogin } from '../parentAccounts.js';
import { UPLOAD_DIR, upload, handleUploadError, buildFileMeta } from '../uploads.js';
import {
  findOrCreateConversation, listMessages, addMessage, markRead,
  setTyping, isTyping, getMessageFile, conversationSummaryForParty,
} from '../conversations.js';

function verifyStudentLogin(email, password) {
  const student = students.list().find((s) => s.studentEmail && s.studentEmail.toLowerCase() === email.toLowerCase());
  if (!student) return null;
  if (!student.studentPasswordHash || !bcrypt.compareSync(password, student.studentPasswordHash)) return null;
  return student;
}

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
    rating: s.rating || 0,
  };
}

function publicFile(f) {
  if (f.type === 'link') return { id: f.id, type: 'link', name: f.label, kind: 'link', url: f.url };
  return { id: f.id, type: 'file', name: f.originalName, kind: f.kind, size: f.size };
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
  if (!file || !file.storedName) return res.status(404).json({ error: 'File not found' });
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
  // ---------- Auth: email + password, for both parents and students ----------
  app.post('/api/telegram/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

    const parent = verifyParentLogin(email, password);
    if (parent) {
      const token = signPortalToken({ id: parent.id, role: 'parent' });
      return res.json({ token, role: 'parent', profile: { childCount: parent.studentIds.length } });
    }

    const student = verifyStudentLogin(email, password);
    if (student) {
      const token = signPortalToken({ id: student.id, role: 'student' });
      return res.json({ token, role: 'student', profile: publicStudent(student) });
    }

    res.status(401).json({ error: 'Incorrect email or password' });
  });

  // Restores a session on app reopen without asking for the password
  // again, as long as the saved token is still valid.
  app.get('/api/telegram/me', requireAuth, (req, res) => {
    if (req.auth.role === 'parent') {
      const account = getParentAccount(req.auth.sub);
      if (!account) return res.status(401).json({ error: 'Session invalid' });
      return res.json({ role: 'parent', profile: { childCount: account.studentIds.length } });
    }
    if (req.auth.role === 'student') {
      const student = students.get(req.auth.sub);
      if (!student) return res.status(401).json({ error: 'Session invalid' });
      return res.json({ role: 'student', profile: publicStudent(student) });
    }
    res.status(401).json({ error: 'Session invalid' });
  });

  // ---------- Parent ----------
  app.get('/api/telegram/parent/children', requireAuth, requireRole('parent'), (req, res) => {
    const kids = studentsForParent(req.auth.sub).map(publicStudent);
    res.json({ items: kids });
  });

  function ownedChild(req, res) {
    const kids = studentsForParent(req.auth.sub);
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
    const student = students.get(req.auth.sub);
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

  // ---------- Chat with the academy (parent or student side) ----------
  // One conversation per account, found or created on first touch — the
  // school's staff is a single shared inbox on the other end.
  function partySenderName(req) {
    if (req.auth.role === 'parent') {
      const account = getParentAccount(req.auth.sub);
      const kids = account ? studentsForParent(account.id) : [];
      return kids.length ? `Parent of ${kids.map((s) => s.name).join(', ')}` : 'Parent';
    }
    return students.get(req.auth.sub)?.name || 'Student';
  }
  function partyConversation(req) {
    return findOrCreateConversation(req.auth.role, req.auth.sub);
  }

  app.get('/api/telegram/conversation', requireAuth, requireRole('parent', 'student'), (req, res) => {
    res.json(conversationSummaryForParty(partyConversation(req)));
  });

  app.get('/api/telegram/conversation/messages', requireAuth, requireRole('parent', 'student'), (req, res) => {
    const conversation = partyConversation(req);
    const items = listMessages(conversation.id);
    markRead(conversation.id, 'party');
    res.json({ items });
  });

  app.post('/api/telegram/conversation/messages', requireAuth, requireRole('parent', 'student'), (req, res) => {
    const text = (req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Message text is required' });
    const conversation = partyConversation(req);
    const message = addMessage(conversation.id, {
      senderType: 'party', senderId: req.auth.sub, senderName: partySenderName(req), kind: 'text', text,
    });
    res.status(201).json({ item: message });
  });

  app.post(
    '/api/telegram/conversation/messages/file',
    requireAuth, requireRole('parent', 'student'), upload.single('file'), handleUploadError,
    (req, res) => {
      if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });
      const conversation = partyConversation(req);
      const file = buildFileMeta(req.file);
      const message = addMessage(conversation.id, {
        senderType: 'party', senderId: req.auth.sub, senderName: partySenderName(req),
        kind: file.kind === 'audio' ? 'voice' : 'file', file,
      });
      res.status(201).json({ item: message });
    },
  );

  app.get('/api/telegram/conversation/messages/:messageId/file', requireAuth, requireRole('parent', 'student'), (req, res) => {
    const conversation = partyConversation(req);
    sendFile(res, getMessageFile(conversation.id, req.params.messageId));
  });

  app.post('/api/telegram/conversation/typing', requireAuth, requireRole('parent', 'student'), (req, res) => {
    setTyping(partyConversation(req).id, 'party');
    res.status(204).end();
  });

  app.get('/api/telegram/conversation/typing', requireAuth, requireRole('parent', 'student'), (req, res) => {
    res.json({ typing: isTyping(partyConversation(req).id, 'staff') });
  });
}
