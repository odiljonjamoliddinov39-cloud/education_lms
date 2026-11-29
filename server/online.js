import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { requireAuth } from './auth.js';
import { hasPermission } from './roles.js';
import { findById } from './store.js';
import { groups, lessons, students, isArchived, isOnBreak } from './entities.js';
import { todayIso } from './payments.js';
import { parseTimeRange, DAYS } from './schedule.js';
import { sendMessage, sendMessageWithAppButton } from './telegram/bot.js';

// Online lessons on a self-hosted Jitsi Meet.
//
//   lesson.online = { room, startedAt, startedBy: { id, name }, endedAt: null | ISO }
//
// The Jitsi server (outside this repo) runs with token authentication and guests switched off, so nobody gets in without a token
// signed here. Settings come from the environment: JITSI_DOMAIN, JITSI_APP_ID, JITSI_APP_SECRET. Without them every endpoint here
// answers 503 and the dashboard hides the buttons.
//
// Who may join:
//   staff    the group's teacher or assistant (moderator), or an administrator who passes the group check (guest, no moderator rights)
//   student  in the lesson's group, active (not archived, not on a break), and not past the Telegram grace period for payment

const GRACE_DAYS = Number(process.env.TELEGRAM_GRACE_DAYS) || 3;
const AFTER_LESSON_MIN = 15;     // the token stays valid this long after the lesson's end
const DEFAULT_LESSON_MIN = 90;   // when the group has no readable time for that weekday
const MIN_WINDOW_MIN = 60;       // a lesson started late still gets at least this long
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function jitsiConfig() {
  const domain = (process.env.JITSI_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const appId = (process.env.JITSI_APP_ID || '').trim();
  const secret = process.env.JITSI_APP_SECRET || '';
  return { domain, appId, secret, configured: Boolean(domain && appId && secret) };
}

const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
// When the lesson ends: the group's time for that weekday on the lesson's date, read on the Tashkent clock (UTC+5).
export function lessonEndsAt(lesson, group, startedAt) {
  const date = ISO_DATE.test(lesson.date || '') ? lesson.date : todayIso();
  const wd = DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];
  let end = null;
  for (const s of group?.sessions || []) {
    const days = Array.isArray(s.days) ? s.days : s.day ? [s.day] : [];
    if (!days.includes(wd)) continue;
    const t = parseTimeRange(s.time);
    if (t) { end = t.end; break; }
  }
  const started = Date.parse(startedAt);
  const fromClock = end ? Date.parse(`${date}T${end}:00+05:00`) : started + DEFAULT_LESSON_MIN * 60000;
  return Math.max(fromClock, started + MIN_WINDOW_MIN * 60000);
}

// The claims Jitsi reads. How a moderator is spelled depends on the installed Jitsi version: recent ones read context.user.moderator,
// older ones the affiliation. Both are set; check the docs of the version you run.
export function signJoinToken({ lesson, group, user, moderator }) {
  const cfg = jitsiConfig();
  const nowSec = Math.floor(Date.now() / 1000);
  const endMs = lessonEndsAt(lesson, group, lesson.online.startedAt) + AFTER_LESSON_MIN * 60000;
  const exp = Math.max(nowSec + 60, Math.floor(endMs / 1000));
  const payload = {
    aud: 'jitsi', iss: cfg.appId, sub: cfg.domain, room: lesson.online.room,
    nbf: nowSec - 10, exp,
    affiliation: moderator ? 'owner' : 'member',
    context: { user: { id: user.id, name: user.name, moderator } },
  };
  return { token: jwt.sign(payload, cfg.secret, { algorithm: 'HS256' }), exp };
}

// Same rule the Telegram bot uses for group access: a student keeps access until the grace period after their paid-until date is over.
export function studentMayJoin(student, group) {
  if (!student || !group || student.groupId !== group.id) return { ok: false, error: 'This lesson is not for your group' };
  if (isArchived(student)) return { ok: false, error: 'Your account is not active' };
  if (isOnBreak(student)) return { ok: false, error: 'You are on a break' };
  if (ISO_DATE.test(student.dueDate || '') && todayIso() > addDays(student.dueDate, GRACE_DAYS)) return { ok: false, error: 'Payment is due before you can join the lesson' };
  return { ok: true };
}

const isActive = (lesson) => Boolean(lesson?.online && !lesson.online.endedAt);
export const publicOnline = (lesson) => (isActive(lesson) ? { active: true, startedAt: lesson.online.startedAt } : null);

function joinPayload(lesson, group, user, moderator) {
  const cfg = jitsiConfig();
  const { token, exp } = signJoinToken({ lesson, group, user, moderator });
  return { domain: cfg.domain, room: lesson.online.room, jwt: token, expiresAt: new Date(exp * 1000).toISOString(), moderator, displayName: user.name, url: `https://${cfg.domain}/${lesson.online.room}?jwt=${token}` };
}

// A student's token (called from the Mini App routes, which already authenticated the student).
export function studentJoin(student, lessonId) {
  if (!jitsiConfig().configured) return { status: 503, error: 'Online lessons are not set up yet' };
  const lesson = lessons.get(lessonId);
  const group = lesson ? groups.get(lesson.groupId) : null;
  if (!lesson || !group || lesson.groupId !== student.groupId) return { status: 404, error: 'Lesson not found' };
  const may = studentMayJoin(student, group);
  if (!may.ok) return { status: 403, error: may.error };
  if (!isActive(lesson)) return { status: 409, error: 'No online lesson is running right now' };
  return { status: 200, body: joinPayload(lesson, group, { id: student.id, name: student.name }, false) };
}

// The group chat and every student's own chat hear about it; the student's message opens the Mini App.
function announce(group, lesson) {
  const text = `🎥 Online lesson started: ${group.name}${lesson.topic ? ` — ${lesson.topic}` : ''}\nOpen the app and tap Join.`;
  if (group.tgChatId) sendMessage(group.tgChatId, text);
  const sent = new Set();
  for (const s of students.list()) {
    if (s.groupId !== group.id || isArchived(s) || isOnBreak(s) || !s.telegramChatId || sent.has(s.telegramChatId)) continue;
    sent.add(s.telegramChatId);
    sendMessageWithAppButton(s.telegramChatId, text, 'Join the lesson');
  }
}

export function registerOnlineRoutes(app, { canManageGroup }) {
  const notReady = (res) => res.status(503).json({ error: 'Online lessons are not set up yet' });
  app.get('/api/online/config', requireAuth, (_req, res) => res.json({ configured: jitsiConfig().configured }));

  // Loads the lesson and works out what this staff member may do with it: a teacher or the assistant moderate, an administrator who
  // passes the group check joins as a guest.
  function staffContext(req, res) {
    if (!jitsiConfig().configured) { notReady(res); return null; }
    const lesson = lessons.get(req.params.id);
    const group = lesson ? groups.get(lesson.groupId) : null;
    if (!lesson || !group) { res.status(404).json({ error: 'Lesson not found' }); return null; }
    const uid = req.auth.sub;
    const moderator = (group.teacherIds || []).includes(uid) || group.assistant?.staffId === uid;
    const allowed = group.assistant?.staffId === uid || (hasPermission(req.auth.role, 'lessons') && canManageGroup(req, group.id));
    if (!allowed) { res.status(403).json({ error: 'You are not assigned to this group' }); return null; }
    return { lesson, group, moderator, user: { id: uid, name: findById(uid)?.name || 'Teacher' } };
  }

  app.post('/api/lessons/:id/online/start', requireAuth, (req, res) => {
    const c = staffContext(req, res); if (!c) return;
    if (!c.moderator) return res.status(403).json({ error: 'Only the group\'s teacher or assistant can start an online lesson' });
    if (c.lesson.baseOnly) return res.status(409).json({ error: 'Start the lesson first (give it a date)' });
    let lesson = c.lesson;
    if (!isActive(lesson)) {
      const online = { room: `lms-${lesson.id.replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase()}-${randomBytes(6).toString('hex')}`, startedAt: new Date().toISOString(), startedBy: c.user, endedAt: null };
      lesson = lessons.update(lesson.id, { online });
      announce(c.group, lesson);
    }
    res.status(201).json({ item: lesson, join: joinPayload(lesson, c.group, c.user, true) });
  });

  app.post('/api/lessons/:id/online/end', requireAuth, (req, res) => {
    const c = staffContext(req, res); if (!c) return;
    if (!c.moderator) return res.status(403).json({ error: 'Only the group\'s teacher or assistant can end an online lesson' });
    if (!isActive(c.lesson)) return res.status(409).json({ error: 'No online lesson is running' });
    const lesson = lessons.update(c.lesson.id, { online: { ...c.lesson.online, endedAt: new Date().toISOString() } });
    res.json({ item: lesson });
  });

  app.get('/api/lessons/:id/online/token', requireAuth, (req, res) => {
    const c = staffContext(req, res); if (!c) return;
    if (!isActive(c.lesson)) return res.status(409).json({ error: 'No online lesson is running right now' });
    res.json(joinPayload(c.lesson, c.group, c.user, c.moderator));
  });
}
