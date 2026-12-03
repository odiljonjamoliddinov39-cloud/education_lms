import path from 'node:path';
import bcrypt from 'bcryptjs';
import { requireAuth, requireRole, signPortalToken } from '../auth.js';
import { groups, students, lessons, homework, tgAccessLog, inactiveGroupIds } from '../entities.js';
import { UPLOAD_DIR, upload, handleUploadError, buildFileMeta } from '../uploads.js';
import { verifyInitData } from './initData.js';
import { initialAccessStatus } from './accessControl.js';
import { createOneTimeInviteLink } from './bot.js';
import { studentJoin, publicOnline } from '../online.js';
import {
  findOrCreateConversation, listMessages, addMessage, markRead,
  setTyping, isTyping, getMessageFile, conversationSummaryForParty,
} from '../conversations.js';

// Telegram self-registration (Online/Offline picker) name matching — scoped to
// one group so a same-named student in a different group is never matched by
// mistake. Two passes: the exact pass ignores case and spacing only; the loose
// pass additionally ignores accents/diacritics (Turkish ş ğ ç ö ü ı, é, …),
// apostrophe variants (O'tkir / Oʻtkir / O’tkir / Otkir) and word order
// (Surname Name / Name Surname), and only counts when it points at exactly one
// student, so a near-miss can never link someone to the wrong record.
function normalizeName(value) {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
function looseName(value) {
  const base = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/[ʻʼ’‘`´'ʹ]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  return base.split(/\s+/).filter(Boolean).sort().join(' ');
}
function findStudentInGroupByName(groupId, name) {
  const inGroup = students.list().filter((s) => s.groupId === groupId);
  const exactTarget = normalizeName(name);
  const exact = inGroup.find((s) => normalizeName(s.name) === exactTarget);
  if (exact) return exact;
  const looseTarget = looseName(name);
  if (!looseTarget) return null;
  const loose = inGroup.filter((s) => looseName(s.name) === looseTarget);
  return loose.length === 1 ? loose[0] : null;
}

// A group's mode is stored as 'online' / 'offline'; tolerate stray casing or
// spaces in older records instead of silently treating them as offline.
const isOnlineGroup = (g) => String(g?.mode || '').trim().toLowerCase() === 'online';

// Why Telegram's signed data was refused, as a code the Mini App can turn into
// a message in the student's language (the raw reason stays in the server log).
function verifyFailureCode(reason) {
  if (reason === 'no-init-data' || reason === 'missing-hash' || reason === 'stale' || reason === 'bad-user') return 'open-from-bot';
  return 'verify-failed';
}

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
    // A student on a break shows no debt in the Mini App.
    paymentStatus: s.studyStatus === 'break' ? 'paid' : s.paymentStatus,
    amountDue: s.studyStatus === 'break' ? 0 : s.amountDue,
    studyStatus: s.studyStatus === 'break' ? 'break' : 'learning',
    dueDate: s.dueDate,
    rating: s.rating || 0,
    // Only meaningful once this student has gone through Flow 1
    // (linking their Telegram chat) — undefined otherwise, which the
    // Mini App treats the same as "not set up yet".
    telegramAccessStatus: s.telegramAccessStatus || null,
    tgInviteLink: group?.tgInviteLink || null,
  };
}

function publicFile(f) {
  if (f.type === 'link') return { id: f.id, type: 'link', name: f.label, kind: 'link', url: f.url };
  return { id: f.id, type: 'file', name: f.originalName, kind: f.kind, size: f.size };
}

function lessonsForStudent(student) {
  return lessons
    .list()
    .filter((l) => l.groupId === student.groupId && !l.baseOnly)
    .map((l) => ({
      id: l.id,
      period: l.period,
      topic: l.topic,
      status: l.status,
      materials: (l.materials || []).map(publicFile),
      attended: l.attendance?.[student.id]?.present ?? null, // null = not marked yet
      online: publicOnline(l), // { active: true } while an online lesson is running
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
        topic: h.topic || '',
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
  // TEMP diagnostic — exposes only whether TELEGRAM_BOT_TOKEN is set and
  // its first 6 characters (never the full secret), to check from a
  // browser whether production's token matches the bot actually issuing
  // initData. Remove once the chat-linking issue is diagnosed.
  app.get('/api/telegram/debug-token', (req, res) => {
    const token = process.env.TELEGRAM_BOT_TOKEN || '';
    res.json({ tokenSet: Boolean(token), tokenPrefix: token ? token.slice(0, 6) : null, tokenLength: token.length });
  });

  // ---------- Auth: email + password, for students ----------
  app.post('/api/telegram/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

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
    if (req.auth.role === 'student') {
      const student = students.get(req.auth.sub);
      if (!student) return res.status(401).json({ error: 'Session invalid' });
      return res.json({ role: 'student', profile: publicStudent(student) });
    }
    res.status(401).json({ error: 'Session invalid' });
  });

  // Links the signed-in portal account to the Telegram chat it's currently
  // open in, so the backend can push upload notifications there later.
  // initData is verified against the bot token (HMAC, per Telegram's
  // WebApp docs) rather than trusted as sent — a client can't spoof
  // someone else's chat id this way.
  app.post('/api/telegram/link-chat', requireAuth, (req, res) => {
    const { initData } = req.body || {};
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const result = verifyInitData(initData, botToken);
    if (!result.ok) {
      console.warn(`Telegram link-chat rejected (${result.reason}) for ${req.auth.role} ${req.auth.sub}`);
      return res.status(400).json({ error: 'Could not verify Telegram data' });
    }

    if (req.auth.role === 'student') {
      const student = students.get(req.auth.sub);
      const patch = { telegramChatId: result.chatId, telegramUsername: result.user.username || null };
      // Only stamp a starting access status the very first time this
      // student links — re-linking (a new device, reopening the app)
      // must never reset an already-tracked overdue/revoked status back
      // to active, or Flow 3's removal could be undone just by opening
      // the Mini App again without actually paying.
      if (!student?.telegramAccessStatus) patch.telegramAccessStatus = initialAccessStatus(student || {});
      students.update(req.auth.sub, patch);
      return res.json({ ok: true });
    }
    res.status(401).json({ error: 'Session invalid' });
  });

  // ---------- Self-registration (Online/Offline picker, no account yet) ----------
  // Lists this academy's groups for the picker — public (nothing here is
  // sensitive: a name and level a prospective student would ask staff for
  // anyway), scoped by mode since the two registration flows show
  // different group lists.
  app.get('/api/telegram/register/groups', (req, res) => {
    const wantOnline = req.query.mode === 'online';
    // Brand-new online students are only offered groups that are currently
    // running; an existing student re-linking keeps seeing every group.
    const off = wantOnline && req.query.new === '1' ? inactiveGroupIds() : new Set();
    const items = groups
      .list()
      .filter((g) => isOnlineGroup(g) === wantOnline && !off.has(g.id))
      .map((g) => ({ id: g.id, name: g.name, level: g.level || null }));
    // Never let a browser, ISP or CDN cache hand out yesterday's list.
    res.set('Cache-Control', 'no-store');
    res.json({ items });
  });

  // Resolves a Telegram user to a student record — by exact name match
  // within the chosen group (offline: create if no match; online +
  // "existing": match only, no create) or by creating a fresh record
  // (offline no-match, or online + "new") — then links telegramChatId,
  // exactly like /link-chat above but for a user with no portal account
  // yet. initData is verified the same way; nothing here trusts a
  // client-supplied chat id.
  app.post('/api/telegram/register', async (req, res) => {
    const { mode, groupId, name, isNew, initData } = req.body || {};
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const verified = verifyInitData(initData, botToken);
    if (!verified.ok) {
      console.warn(`Telegram self-registration rejected (${verified.reason})`);
      return res.status(400).json({ error: 'Could not verify Telegram data', code: verifyFailureCode(verified.reason) });
    }
    const chatId = verified.chatId;

    const wantOnline = mode === 'online';
    const group = groups.get(groupId);
    if (!group || isOnlineGroup(group) !== wantOnline) {
      return res.status(400).json({ error: 'Group not found', code: 'group-not-found' });
    }

    const trimmedName = (name || '').trim();
    if (!trimmedName) return res.status(400).json({ error: 'Name is required' });

    let student = findStudentInGroupByName(group.id, trimmedName);

    if (student) {
      if (student.telegramChatId && String(student.telegramChatId) !== String(chatId)) {
        return res.status(409).json({ error: 'This name is already linked to a different Telegram account. Contact the academy for help.', code: 'linked-elsewhere' });
      }
    } else {
      if (wantOnline && isNew !== true) {
        return res.status(404).json({ error: "No student with that name found in this group. Check the spelling, or choose “New student” instead.", code: 'name-not-found' });
      }
      student = students.create({
        name: trimmedName,
        groupId: group.id,
        paymentStatus: 'pending',
        amountDue: 0,
        discount: 0,
        currency: 'UZS',
        dueDate: '',
        // Nobody on staff has ever seen this person — an account with the
        // 'admissions' permission has to explicitly admit them (see
        // POST /api/students/:id/admit in index.js) before they're let
        // into the actual Telegram group. A student who instead matched
        // an existing staff-entered name (the `if (student)` branch above)
        // never gets this field set at all.
        admissionStatus: 'pending',
      });
    }

    const patch = { telegramChatId: chatId, telegramUsername: verified.user.username || null };
    // Same rule as /link-chat: never reset an already-tracked
    // overdue/revoked status back to active just by registering again.
    if (!student.telegramAccessStatus) patch.telegramAccessStatus = initialAccessStatus(student);
    student = students.update(student.id, patch);

    tgAccessLog.create({ studentId: student.id, groupId: group.id, action: 'self_registered', reason: mode });

    const pendingAdmission = student.admissionStatus === 'pending';

    // Online groups hand out a direct one-time join link (no approval
    // step) rather than routing through the payment-gated join-request
    // flow — non-fatal if it can't be created (bot not admin yet, chat id
    // not set): registration still succeeds, just without a link to show.
    // Withheld entirely while awaiting admission — see admissionStatus
    // above; issued later by POST /api/students/:id/admit once approved.
    let inviteLink = null;
    if (wantOnline && group.tgChatId && botToken && !pendingAdmission) {
      try {
        const link = await createOneTimeInviteLink(group.tgChatId, `Register ${student.id}`);
        inviteLink = link.invite_link;
      } catch (err) {
        console.warn(`Could not create a one-time invite link for group ${group.id}:`, err.message);
      }
    }

    const token = signPortalToken({ id: student.id, role: 'student' });
    res.json({ token, role: 'student', profile: publicStudent(student), inviteLink, pendingAdmission });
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

  // Join an online lesson: the same signed token the dashboard gets, for a student of the lesson's group.
  app.get('/api/telegram/student/lessons/:lessonId/online/token', requireAuth, requireRole('student'), (req, res) => {
    const student = selfStudent(req, res);
    if (!student) return;
    const r = studentJoin(student, req.params.lessonId);
    if (r.status !== 200) return res.status(r.status).json({ error: r.error });
    res.json(r.body);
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

  // ---------- Chat with the academy (student side) ----------
  // One conversation per account, found or created on first touch — the
  // school's staff is a single shared inbox on the other end.
  function partySenderName(req) {
    return students.get(req.auth.sub)?.name || 'Student';
  }
  function partyConversation(req) {
    return findOrCreateConversation(req.auth.role, req.auth.sub);
  }

  app.get('/api/telegram/conversation', requireAuth, requireRole('student'), (req, res) => {
    res.json(conversationSummaryForParty(partyConversation(req)));
  });

  app.get('/api/telegram/conversation/messages', requireAuth, requireRole('student'), (req, res) => {
    const conversation = partyConversation(req);
    const items = listMessages(conversation.id);
    markRead(conversation.id, 'party');
    res.json({ items });
  });

  app.post('/api/telegram/conversation/messages', requireAuth, requireRole('student'), (req, res) => {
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
    requireAuth, requireRole('student'), upload.single('file'), handleUploadError,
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

  app.get('/api/telegram/conversation/messages/:messageId/file', requireAuth, requireRole('student'), (req, res) => {
    const conversation = partyConversation(req);
    sendFile(res, getMessageFile(conversation.id, req.params.messageId));
  });

  app.post('/api/telegram/conversation/typing', requireAuth, requireRole('student'), (req, res) => {
    setTyping(partyConversation(req).id, 'party');
    res.status(204).end();
  });

  app.get('/api/telegram/conversation/typing', requireAuth, requireRole('student'), (req, res) => {
    res.json({ typing: isTyping(partyConversation(req).id, 'staff') });
  });
}
