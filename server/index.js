import { registerPlanBookRoutes } from './planBooks.js';
import { registerPlanRoutes } from './planCollections.js';
import { registerPaymentRoutes, todayIso, staleDueDate } from './payments.js';
import { registerArchiveRoutes } from './archive.js';
import { registerLessonBellRoute } from './lessonBell.js';
import { registerAssistantRoutes, assistantMissed } from './assistants.js';
import { registerStudentCardRoutes, raterOf } from './studentCard.js';
import { registerSalesRoutes, startSalesSync } from './salesRoutes.js';
import { registerAttendanceRoutes, attendanceBlock, missedDays } from './attendance.js';
import { registerFinanceRoutes, loadConfig as loadFinanceConfig, accessIds as financeAccessIds } from './finance.js';
import { LEVELS } from './levels.js';
import { registerScheduleRoutes } from './schedule.js';
import { registerLessonBaseRoutes, applyBaseToGroup, removeUnusedBaseLessons, lessonBases, buildBasesOnceAtStartup } from './lessonBases.js';
import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import bcrypt from 'bcryptjs';
import { requireAuth, requirePermission, requireAnyPermission, signToken, keepStudentsInTheirArea, loginLocked, loginFailed, loginSucceeded } from './auth.js';
import { countUnscopedActive, createUser, deleteUser, findByEmail, findById, listUsers, updateUser } from './store.js';
import { groups, students, lessons, homework, topics, isArchived, isOnBreak, STUDY_STATUSES, groupStatus, inactiveGroupIds } from './entities.js';
import { seedDefaultRoles, listRoles, getRole, createRole, updateRole, deleteRole, normalizePermissions, hasPermission, isUnscopedRole, countUnscopedRoles } from './roles.js';
import { registerFileRoutes, UPLOAD_DIR, upload, handleUploadError, buildFileMeta } from './uploads.js';
import {
  findOrCreateConversation, getConversation, listConversationsForStaff,
  listMessages, addMessage, markRead, setTyping, isTyping, getMessageFile,
} from './conversations.js';
import { createNotification, listNotificationsFor, markNotificationRead, markAllNotificationsRead } from './notifications.js';
import { createEvent, listEvents, getEvent, addEventComment, setEventStatus } from './events.js';
import { unlinkSync } from 'node:fs';
import path from 'node:path';
import { registerTelegramRoutes } from './telegram/routes.js';
import { registerOnlineRoutes } from './online.js';
import {
  startBot, sendMessage, sendAndPinAppButtonMessage, sendMessageWithAppButton, sendMessageWithUrlButton,
  createInviteLink, createOneTimeInviteLink, getChat, kickMember, migratedChatId,
} from './telegram/bot.js';
import { handleJoinRequest, handleMyChatMember, handleAddGroupCommand, handleGroupMessage, dismissChat, allowChat, runDailyAccessSweep, reactivateIfPaid } from './telegram/accessControl.js';
import { handleHomeworkMessage } from './telegram/groupHomework.js';
import { isUtelConfigured, requestCallback, getUtelStatus, connectUtel, disconnectUtel, diagnoseOutboundCalling, getSocketInfo, findFreeExtensions, createExtension } from './utel.js';
import { applyOverduePayments } from './paymentSweep.js';
import { registerBackupRoute } from './backup.js';
import { notifyAbsences, newlyAbsent, sweepUnmarkedLessons } from './lessonAlerts.js';
import { runFixedLessonsMigrationOnce, recalcPayments, lastRecalcReport } from './paymentRecalc.js';
import { installConsoleCapture, getLogs, clearLogs, rawConsole } from './logStore.js';
import { sendXlsx } from './exportXlsx.js';
import { getSetting, setSetting } from './settings.js';
import cron from 'node-cron';

// Installed before any other startup code runs, so every console.log/warn/
// error from here on (role seeding, bot startup, the payment sweep, every
// request handler) also lands in the in-memory buffer the admin Logs page
// reads — see server/logStore.js.
installConsoleCapture();

function removeFilesFor(record, fieldName) {
  for (const file of record?.[fieldName] || []) {
    try {
      unlinkSync(path.join(UPLOAD_DIR, file.storedName));
    } catch {
      // Already gone — nothing to clean up.
    }
  }
}

// Pushes a Telegram DM to every linked student in a group — used for new
// lesson materials/homework attachments and for new lessons/assignments
// themselves. Best-effort (sendMessage swallows its own errors) so a
// missing/blocked chat never affects the action it's attached to.
function notifyGroup(groupId, text) {
  if (inactiveGroupIds().has(groupId)) return; // an inactive group gets no messages
  const sentTo = new Set();
  for (const student of students.list()) {
    if (student.groupId !== groupId) continue;
    if (student.telegramChatId && !sentTo.has(student.telegramChatId)) {
      sentTo.add(student.telegramChatId);
      sendMessage(student.telegramChatId, text);
    }
  }
}

// Unambiguous charset — no 0/O/1/I — since staff read this off-screen to
// hand it to a student.
const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
function generatePassword(length = 10) {
  let out = '';
  for (let i = 0; i < length; i++) out += PASSWORD_CHARS[Math.floor(Math.random() * PASSWORD_CHARS.length)];
  return out;
}

function notifyGroupOfNewMaterial(record, meta, kindLabel, subject) {
  const name = meta.type === 'link' ? meta.label : meta.originalName;
  notifyGroup(record.groupId, `📎 New ${kindLabel}${subject ? ` for "${subject}"` : ''}: ${name}`);
}

const PORT = process.env.PORT || 4000;
const app = express();

// Comma-separated list of allowed origins in production (the dashboard on
// Vercel, the Mini App on Railway). Left unset, everything is allowed —
// convenient for local dev, but set this once the frontends are deployed.
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : {}));
app.use(express.json());
app.use('/api', keepStudentsInTheirArea);
app.use(express.urlencoded({ extended: true, limit: '200kb' })); // Bitrix24 / amoCRM webhooks

// Every request, logged after it finishes (by then req.auth is set if the
// route required it, so the actor is attributed) — this is what makes the
// admin Logs page show every button press as "every button press ends up
// as an API call" rather than needing separate client-side click tracking.
// Health checks and the Logs page's own 5s poll are skipped so they don't
// crowd out everything else in the fixed-size ring buffer.
app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    if (req.path === '/api/health' || (req.method === 'GET' && req.path === '/api/logs')) return;
    const who = req.auth ? `${req.auth.role}:${req.auth.sub}` : 'anon';
    console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - startedAt}ms — ${who}`);
  });
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

// sipPassword is the extension's SIP registration secret (used only
// server-side, to hand to the account's own owner via
// /api/telephony/sip-credentials) — never returned in a user list/profile,
// same treatment as passwordHash.
function publicUser(u) {
  const { passwordHash, sipPassword, ...rest } = u;
  return rest;
}

// ---------- Seed default roles + a default administrator on first boot ----------
// This is the only account (and the only data) a fresh install ever gets —
// no sample students, groups, lessons, or homework. Everything else is
// created for real, by a real administrator, from an empty state.
seedDefaultRoles();
// No fixed/known default password — a fresh install generates a random
// one and prints it once to the server console, same as every student
// login this app hands out. Never logged again after this boot,
// never stored anywhere but the (bcrypt-hashed) users collection.
const DEFAULT_ADMIN_EMAIL = 'admin@launchdeck.local';
if (listUsers().length === 0) {
  const password = generatePassword();
  const passwordHash = bcrypt.hashSync(password, 10);
  createUser({ name: 'Administrator', email: DEFAULT_ADMIN_EMAIL, passwordHash, role: 'administrator' });
  // rawConsole, not console — this password must reach the real terminal
  // once and never sit in the shared log buffer (server/logStore.js) any
  // 'team'-permission admin can browse from the dashboard.
  rawConsole.log('No accounts found — seeded a default administrator:');
  rawConsole.log(`  email:    ${DEFAULT_ADMIN_EMAIL}`);
  rawConsole.log(`  password: ${password}`);
  rawConsole.log('  (sign in, then create real accounts and change this one)');
}

// ---------- Auth ----------
// The role a signed-in person gets, with the two Finance pages decided per person: the general report only for the
// people attached under "Permissions" there, "Report" (their own salary) for every staff member.
function effectiveRole(user) {
  const role = getRole(user.role);
  if (!role) return null;
  const fin = loadFinanceConfig();
  return {
    ...role,
    permissions: {
      ...role.permissions,
      // The general report is only for the people attached to it; "Report" (a person's own) is for everyone.
      finance: financeAccessIds(fin).includes(user.id),
      report: true,
    },
  };
}

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  const wait = loginLocked(email);
  if (wait) return res.status(429).json({ error: `Too many wrong attempts. Try again in ${Math.ceil(wait / 60)} minute(s).` });
  const user = findByEmail(email);
  if (!user || !user.active || !bcrypt.compareSync(password, user.passwordHash)) {
    loginFailed(email);
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  loginSucceeded(email);
  const token = signToken(user);
  res.json({ token, user: publicUser(user), role: effectiveRole(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = findById(req.auth.sub);
  if (!user || !user.active) return res.status(401).json({ error: 'Session no longer valid' });
  res.json({ user: publicUser(user), role: effectiveRole(user) });
});

// ---------- Account management (team permission) ----------
app.get('/api/users', requireAuth, requirePermission('team'), (req, res) => {
  res.json({ users: listUsers().map(publicUser) });
});

app.post('/api/users', requireAuth, requirePermission('team'), (req, res) => {
  const { name, email, password, role, teachingMode } = req.body || {};
  if (teachingMode && !['online', 'offline', 'both'].includes(teachingMode)) return res.status(400).json({ error: 'teachingMode must be online, offline or both' });
  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Name, email, password, and role are all required' });
  }
  if (!getRole(role)) return res.status(400).json({ error: 'That role does not exist' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (findByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });

  const passwordHash = bcrypt.hashSync(password, 10);
  const user = createUser({ name, email, passwordHash, role });
  if (teachingMode) updateUser(user.id, { teachingMode });
  res.status(201).json({ user: publicUser(user) });
});

app.patch('/api/users/:id', requireAuth, requirePermission('team'), (req, res) => {
  const target = findById(req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });

  const { name, email, role, active, password, sipExtension, sipPassword, teachingMode } = req.body || {};
  const patch = {};
  if (teachingMode !== undefined) {
    if (teachingMode && !['online', 'offline', 'both'].includes(teachingMode)) return res.status(400).json({ error: 'teachingMode must be online, offline or both' });
    patch.teachingMode = teachingMode || '';
  }
  if (name !== undefined) patch.name = name;
  if (email !== undefined) {
    if (!email || !email.includes('@')) return res.status(400).json({ error: 'A valid email is required' });
    const existing = findByEmail(email);
    if (existing && existing.id !== target.id) {
      return res.status(409).json({ error: 'An account with that email already exists' });
    }
    patch.email = email;
  }
  if (role !== undefined) {
    if (!getRole(role)) return res.status(400).json({ error: 'That role does not exist' });
    patch.role = role;
  }
  if (active !== undefined) patch.active = Boolean(active);
  if (password) {
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    patch.passwordHash = bcrypt.hashSync(password, 10);
  }
  if (sipExtension !== undefined) patch.sipExtension = String(sipExtension).trim();
  if (sipPassword !== undefined) patch.sipPassword = String(sipPassword).trim();

  const demotesOrDeactivatesLastAdmin =
    isUnscopedRole(target.role) &&
    ((patch.role && !isUnscopedRole(patch.role)) || patch.active === false) &&
    countUnscopedActive() <= 1;
  if (demotesOrDeactivatesLastAdmin) {
    return res.status(400).json({ error: 'Cannot remove the last account with full, unscoped access' });
  }

  const updated = updateUser(req.params.id, patch);
  res.json({ user: publicUser(updated) });
});

app.delete('/api/users/:id', requireAuth, requirePermission('team'), (req, res) => {
  const target = findById(req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });
  if (target.id === req.auth.sub) return res.status(400).json({ error: 'You cannot delete your own account' });
  if (isUnscopedRole(target.role) && countUnscopedActive() <= 1) {
    return res.status(400).json({ error: 'Cannot remove the last account with full, unscoped access' });
  }
  deleteUser(req.params.id);
  res.status(204).end();
});

// ---------- Roles & permissions (team permission) ----------
app.get('/api/roles', requireAuth, requirePermission('team'), (req, res) => {
  res.json({ items: listRoles() });
});

app.post('/api/roles', requireAuth, requirePermission('team'), (req, res) => {
  const { name, permissions, unscoped } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Role name is required' });
  const row = createRole({ name: name.trim(), permissions, unscoped });
  res.status(201).json({ item: row });
});

app.patch('/api/roles/:id', requireAuth, requirePermission('team'), (req, res) => {
  const role = getRole(req.params.id);
  if (!role) return res.status(404).json({ error: 'Role not found' });
  if (role.locked) return res.status(400).json({ error: 'The Administrator role cannot be changed' });

  const { name, permissions, unscoped } = req.body || {};
  const patch = {};
  if (name !== undefined) {
    if (!name.trim()) return res.status(400).json({ error: 'Role name is required' });
    patch.name = name.trim();
  }
  if (permissions !== undefined) patch.permissions = normalizePermissions(permissions);
  if (unscoped !== undefined) {
    // Guard here too, not just on delete/user-removal: flipping the last
    // unscoped role's flag off is the same "nobody has full access
    // anymore" outcome as deleting it.
    if (role.unscoped && !unscoped && countUnscopedRoles() <= 1) {
      return res.status(400).json({ error: 'Cannot remove full access from the last unscoped role' });
    }
    patch.unscoped = Boolean(unscoped);
  }

  res.json({ item: updateRole(req.params.id, patch) });
});

app.delete('/api/roles/:id', requireAuth, requirePermission('team'), (req, res) => {
  const role = getRole(req.params.id);
  if (!role) return res.status(404).json({ error: 'Role not found' });
  const inUse = listUsers().filter((u) => u.role === req.params.id).length;
  if (inUse > 0) {
    return res.status(400).json({ error: `Cannot delete: ${inUse} account${inUse === 1 ? '' : 's'} still ${inUse === 1 ? 'has' : 'have'} this role` });
  }
  if (role.unscoped && countUnscopedRoles() <= 1) {
    return res.status(400).json({ error: 'Cannot delete the last role with full, unscoped access — create another one first' });
  }
  deleteRole(req.params.id);
  res.status(204).end();
});

// ---------- Utel integration settings (team permission) ----------
// Lets an administrator connect Utel (utel.uz click-to-call) from the
// Team & Roles screen instead of SSH-ing in to edit server env vars.
// Connecting logs in against Utel's own API right away, so a bad domain
// or wrong password fails immediately with a clear error instead of
// silently saving something broken. Only the resulting access token is
// stored — never the password.
app.get('/api/settings/utel', requireAuth, requirePermission('team'), (req, res) => {
  res.json(getUtelStatus());
});

app.put('/api/settings/utel', requireAuth, requirePermission('team'), async (req, res) => {
  const { domain, email, password } = req.body || {};
  if (!domain?.trim() || !email?.trim() || !password?.trim()) {
    return res.status(400).json({ error: 'Domain, email, and password are all required' });
  }
  try {
    await connectUtel({ domain: domain.trim(), email: email.trim(), password: password.trim() });
    res.json(getUtelStatus());
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/settings/utel', requireAuth, requirePermission('team'), async (req, res) => {
  await disconnectUtel();
  res.status(204).end();
});

// ---------- Telegram group-access sweep toggle (team permission) ----------
// Off by default so a fresh deploy never starts kicking real group
// members before onboarding (linking existing members, posting the
// registration deadline, revoking old invite links) is actually done —
// the admin turns this on themselves once that's finished.
app.get('/api/settings/telegram-access', requireAuth, requirePermission('team'), (req, res) => {
  res.json({ enabled: Boolean(getSetting('telegramAccessSweepEnabled')), graceDays: Number(process.env.TELEGRAM_GRACE_DAYS) || 3 });
});

app.put('/api/settings/telegram-access', requireAuth, requirePermission('team'), (req, res) => {
  setSetting('telegramAccessSweepEnabled', Boolean(req.body?.enabled));
  res.json({ enabled: Boolean(getSetting('telegramAccessSweepEnabled')) });
});

// Manual sweep trigger for testing — runs the exact same warn/revoke pass
// as the 09:00 cron job, on demand, regardless of the toggle above (which
// only gates the *scheduled* run). Lets an admin verify the flow against a
// real test student/group without waiting for the actual cron tick.
app.post('/api/settings/telegram-access/run-sweep', requireAuth, requirePermission('team'), async (req, res) => {
  try {
    await runDailyAccessSweep();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Logs (Team & Roles permission — same gate as every other
// server-internals panel: Utel, the LMS API key, role management) ----------
app.get('/api/logs', requireAuth, requirePermission('team'), (req, res) => {
  res.json({ items: getLogs() });
});

app.delete('/api/logs', requireAuth, requirePermission('team'), (req, res) => {
  clearLogs();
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

// Same as requireGroup, but also rejects a scoped (non-administrator)
// requester who isn't assigned to teach that group — used everywhere a
// lesson/homework/rating write names a groupId.
function requireManageableGroup(req, groupId, res) {
  const group = requireGroup(groupId, res);
  if (!group) return null;
  if (!canManageGroup(req, groupId)) {
    res.status(403).json({ error: 'You are not assigned to this group' });
    return null;
  }
  return group;
}

// Which of a group's listed teachers are marked "support" (paid by the support rules instead of the main-teacher rules).
// Only people who are in the teacher list can be marked.
const cleanSupportIds = (supportIds, teacherIds) => [...new Set(Array.isArray(supportIds) ? supportIds.map(String) : [])].filter((id) => (teacherIds || []).includes(id));

function withStudentCount(group) {
  const teacherIds = group.teacherIds || [];
  const supportIds = cleanSupportIds(group.supportTeacherIds, teacherIds);
  const teacherNames = teacherIds.map((id) => findById(id)?.name).filter(Boolean);
  const mainNames = teacherIds.filter((id) => !supportIds.includes(id)).map((id) => findById(id)?.name).filter(Boolean);
  const supportNames = supportIds.map((id) => findById(id)?.name).filter(Boolean);
  // Probniy (testing) students are counted on their own, not in studentCount.
  const status = groupStatus(group);
  // An inactive group shows no student numbers at all.
  const here = status.active ? students.list().filter((s) => s.groupId === group.id && !isArchived(s)) : [];
  return {
    ...group, studentCount: here.filter((s) => !s.isTrial).length, trialCount: here.filter((s) => s.isTrial).length, teacherNames, mainNames, supportNames, supportTeacherIds: supportIds,
    enabled: group.enabled !== false, activeFrom: group.activeFrom || '', activeTo: group.activeTo || '',
    isActive: status.active, inactiveReason: status.reason,
    // past lesson days still waiting for attendance (shown red on the group card)
    missedDays: status.active ? missedDays(group) : 0,
    assistantMissed: status.active && group.assistant ? assistantMissed(group.id) : 0,
    assistantName: group.assistant ? findById(group.assistant.staffId)?.name || '' : '',
  };
}

// ---------- Groups (read: any signed-in role · write: groups permission) ----------
app.get('/api/groups', requireAuth, (req, res) => {
  let items = groups.list();
  // Inactive groups are only listed for the Groups page, which has to show them to switch them back on.
  const withInactive = req.query.includeInactive === '1' && hasPermission(req.auth.role, 'groups');
  if (!withInactive) { const off = inactiveGroupIds(); items = items.filter((g) => !off.has(g.id)); }
  if (isScopedToOwnGroups(req.auth)) {
    const allowed = readableGroupIds(req);
    items = items.filter((g) => allowed.has(g.id));
  }
  res.json({ items: items.map(withStudentCount) });
});

app.get('/api/groups/export', requireAuth, requirePermission('groups'), (req, res) => {
  const offGroups = inactiveGroupIds();
  let list = groups.list().filter((g) => !offGroups.has(g.id));
  if (isScopedToOwnGroups(req.auth)) {
    const allowed = new Set(assignedGroupIds(req.auth.sub));
    list = list.filter((g) => allowed.has(g.id));
  }
  const rows = list.map(withStudentCount).map((g) => ({
    name: g.name,
    level: g.level,
    mode: g.mode === 'online' ? 'Online' : 'Offline',
    teachers: (g.teacherNames || []).join(', '),
    studentCount: g.studentCount,
    trialCount: g.trialCount,
    sessions: (g.sessions || [])
      .map((s) => `${(Array.isArray(s.days) ? s.days : s.day ? [s.day] : []).join(',')} ${s.time || ''} @ ${s.room || ''}`.trim())
      .join('; '),
  }));
  sendXlsx(res, 'groups.xlsx', [{
    name: 'Groups',
    columns: [
      { header: 'Group', key: 'name', width: 24 },
      { header: 'Level', key: 'level', width: 12 },
      { header: 'Format', key: 'mode', width: 12 },
      { header: 'Teacher(s)', key: 'teachers', width: 28 },
      { header: 'Students', key: 'studentCount', width: 10 },
      { header: 'Probniy', key: 'trialCount', width: 10 },
      { header: 'Weekly sessions', key: 'sessions', width: 40 },
    ],
    rows,
  }]);
});


// Groups need to pick which staff teach them, but assigning shouldn't
// require the 'team' permission — just enough of the roster to build a
// picker: id, name, and role. Limited to roles that can actually hold
// lessons (so e.g. a sales manager never shows up as an assignable
// "teacher").
// The Topics page needs the same picker (a lesson base belongs to a teacher).
app.get('/api/teachers', requireAuth, (req, res, next) => (hasPermission(req.auth.role, 'topics') ? next() : requirePermission('groups')(req, res, next)), (req, res) => {
  const items = listUsers()
    .filter((u) => u.active && hasPermission(u.role, 'lessons'))
    .map((u) => ({ id: u.id, name: u.name, role: u.role }));
  res.json({ items });
});

// Minimal account roster for plan-sharing. Include every staff account,
// regardless of role or active state; never return login or SIP secrets.
registerPlanRoutes(app);
registerPlanBookRoutes(app);
registerPaymentRoutes(app, {
  isScopedToOwnGroups, assignedGroupIds, canManageGroup,
  // A payment moves the student's date, which can bring back Telegram access.
  onDueDateChanged: (student, previousAccessStatus) => reactivateIfPaid(student, previousAccessStatus),
});
registerArchiveRoutes(app, { canManageGroup });
registerLessonBaseRoutes(app, { canManageGroup, canManageHomework });
registerFinanceRoutes(app);
registerSalesRoutes(app);
registerAttendanceRoutes(app, { canManageGroup, sendMessage });
registerLessonBellRoute(app, { isScopedToOwnGroups, assignedGroupIds });
registerAssistantRoutes(app, { canManageGroup, isManager: (req) => financeAccessIds().includes(req.auth.sub) });
registerStudentCardRoutes(app, { isScopedToOwnGroups, readableGroupIds });
buildBasesOnceAtStartup();
registerScheduleRoutes(app, { isScopedToOwnGroups, assignedGroupIds, canManageGroup });

// Deliberately narrower than the picker above: the dashboard's "Teachers"
// stat means literally the Teacher role headcount, not every account that
// happens to carry lessons permission (which includes admins) — so this
// counts by role *name* rather than by permission.
app.get('/api/teachers/count', requireAuth, requirePermission('groups'), (req, res) => {
  const count = listUsers().filter((u) => u.active && getRole(u.role)?.name === 'Teacher').length;
  res.json({ count });
});

// A group's level is one of the CEFR levels. An older group that still carries
// free text (e.g. "Level 2") keeps it until someone changes the level.
const GROUP_LEVELS = LEVELS;
const cleanGroupLevel = (v) => String(v || '').trim().toUpperCase();

// The switch and the two dates that say when a group is active (see groupStatus).
const isRealDay = (d) => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = Date.parse(`${d}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
};
function groupActivityFields(body, existing) {
  const out = {};
  if (body.enabled !== undefined) out.enabled = Boolean(body.enabled);
  for (const key of ['activeFrom', 'activeTo']) {
    if (body[key] === undefined) continue;
    const v = body[key] === null ? '' : String(body[key]).trim();
    if (v && !isRealDay(v)) return { error: 'Pick a real date for when the group is active' };
    out[key] = v;
  }
  const from = out.activeFrom !== undefined ? out.activeFrom : (existing?.activeFrom || '');
  const to = out.activeTo !== undefined ? out.activeTo : (existing?.activeTo || '');
  if (from && to && from > to) return { error: 'The group cannot end before it starts' };
  return { fields: out };
}

app.post('/api/groups', requireAuth, requirePermission('groups'), (req, res) => {
  const { name, level, teacherIds, supportTeacherIds, sessions, mode, tgChatId, baseId } = req.body || {};
  if (!name || !level) return res.status(400).json({ error: 'Name and level are required' });
  if (!GROUP_LEVELS.includes(cleanGroupLevel(level))) return res.status(400).json({ error: `Pick a level from the list (${GROUP_LEVELS.join(', ')})` });
  if (baseId && !lessonBases.get(baseId)) return res.status(400).json({ error: 'That lesson base no longer exists' });
  const activity = groupActivityFields(req.body || {}, null);
  if (activity.error) return res.status(400).json({ error: activity.error });
  const row = groups.create({
    ...activity.fields,
    name,
    level: cleanGroupLevel(level),
    teacherIds: Array.isArray(teacherIds) ? teacherIds : [],
    supportTeacherIds: cleanSupportIds(supportTeacherIds, Array.isArray(teacherIds) ? teacherIds : []),
    sessions: Array.isArray(sessions) ? sessions : [],
    mode: mode === 'online' ? 'online' : 'offline',
    tgChatId: String(tgChatId || '').trim(),
    tgInviteLink: '',
    baseId: baseId || '',
  });
  // Pinned at creation: the base's lessons arrive as not-yet-taught lessons.
  if (baseId) applyBaseToGroup(row, baseId);
  res.status(201).json({ item: withStudentCount(row) });
});

app.patch('/api/groups/:id', requireAuth, requirePermission('groups'), (req, res) => {
  if (!groups.get(req.params.id)) return res.status(404).json({ error: 'Group not found' });
  if (!canManageGroup(req, req.params.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
  const { name, level, teacherIds, supportTeacherIds, sessions, mode, tgChatId } = req.body || {};
  const patch = {};
  const activity = groupActivityFields(req.body || {}, groups.get(req.params.id));
  if (activity.error) return res.status(400).json({ error: activity.error });
  Object.assign(patch, activity.fields);
  if (name !== undefined) patch.name = name;
  if (level !== undefined) {
    const next = cleanGroupLevel(level);
    // Saving other changes to a group with an older free-text level is fine; changing it needs a real level.
    if (next !== String(groups.get(req.params.id).level || '').trim().toUpperCase()) {
      if (!GROUP_LEVELS.includes(next)) return res.status(400).json({ error: `Pick a level from the list (${GROUP_LEVELS.join(', ')})` });
      patch.level = next;
    }
  }
  if (teacherIds !== undefined) {
    patch.teacherIds = Array.isArray(teacherIds) ? teacherIds : [];
    // A group's support teacher is paid by the support rules; adding them here as well would pay the group's lessons at
    // the main-teacher rate. (A group already saved that way can still be edited: only a new clash is refused.)
    const cur = groups.get(req.params.id);
    const supportId = cur.assistant?.staffId;
    if (supportId && patch.teacherIds.includes(supportId) && !(cur.teacherIds || []).includes(supportId)) {
      return res.status(400).json({ error: `${findById(supportId)?.name || 'This person'} is this group's support teacher (Yordamchi). A person cannot be both: remove them as Yordamchi first to make them the main teacher.` });
    }
  }
  if (teacherIds !== undefined || supportTeacherIds !== undefined) {
    const finalTeachers = patch.teacherIds ?? groups.get(req.params.id).teacherIds ?? [];
    patch.supportTeacherIds = cleanSupportIds(supportTeacherIds !== undefined ? supportTeacherIds : groups.get(req.params.id).supportTeacherIds, finalTeachers);
  }
  if (sessions !== undefined) patch.sessions = Array.isArray(sessions) ? sessions : [];
  if (mode !== undefined) patch.mode = mode === 'online' ? 'online' : 'offline';
  // Changing the linked Telegram supergroup invalidates whatever join
  // link was generated for the old one — cleared here so the admin can't
  // miss regenerating it and leave a link pointing at the wrong chat.
  if (tgChatId !== undefined) {
    const next = String(tgChatId || '').trim();
    if (next !== (groups.get(req.params.id).tgChatId || '')) patch.tgInviteLink = '';
    patch.tgChatId = next;
  }
  res.json({ item: withStudentCount(groups.update(req.params.id, patch)) });
});

// ---------- Telegram group-access setup (groups permission) ----------
function requireBotConfigured(res) {
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    res.status(503).json({ error: 'The Telegram bot is not set up yet — set TELEGRAM_BOT_TOKEN' });
    return false;
  }
  return true;
}

// One reusable join-request link per group, created against the bot's own
// API the moment an admin has entered that group's chat id — regenerating
// just overwrites the stored link with a fresh one (the old link, if
// still shared anywhere, stops working the moment this returns since
// Telegram only honors the most recently issued join-request link this
// bot created with this name per chat... actually each call creates a
// brand-new link object rather than replacing the old one in Telegram
// itself, so the old link needs revoking by hand in the group's own
// invite-link settings if it was ever shared before rotation).
app.post('/api/groups/:id/tg-invite-link', requireAuth, requirePermission('groups'), async (req, res) => {
  const group = groups.get(req.params.id);
  if (!group) return res.status(404).json({ error: 'Group not found' });
  if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
  if (!group.tgChatId) return res.status(400).json({ error: 'Set the Telegram chat id first' });
  if (!requireBotConfigured(res)) return;
  try {
    const link = await createInviteLink(group.tgChatId, `LMS ${group.id}`);
    const updated = groups.update(group.id, { tgInviteLink: link.invite_link });
    res.json({ item: withStudentCount(updated) });
  } catch (err) {
    const newChatId = migratedChatId(err);
    if (newChatId) {
      groups.update(group.id, { tgChatId: String(newChatId) });
      return res.status(409).json({ error: 'This group upgraded to a supergroup — its chat id was updated. Try again.' });
    }
    res.status(502).json({ error: err.message || 'Could not create the invite link — check the bot is an admin in that group' });
  }
});

// Onboarding step: posts (and pins) the "register by this date" notice in
// a group that still has pre-existing members with no tg_user_id on file.
app.post('/api/groups/:id/tg-onboarding-message', requireAuth, requirePermission('groups'), async (req, res) => {
  const group = groups.get(req.params.id);
  if (!group) return res.status(404).json({ error: 'Group not found' });
  if (!canManageGroup(req, group.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
  if (!group.tgChatId) return res.status(400).json({ error: 'Set the Telegram chat id first' });
  if (!requireBotConfigured(res)) return;
  const deadline = (req.body?.deadline || '').trim();
  if (!deadline) return res.status(400).json({ error: 'Deadline is required' });
  const text = `📋 Please register in the mini app by ${deadline} to keep your place in this group.`;
  const ok = await sendAndPinAppButtonMessage(group.tgChatId, text, 'Open Toshqondiy Academy');
  if (!ok) return res.status(502).json({ error: 'Could not post the message — check the bot is an admin in that group' });
  res.json({ ok: true });
});

// Manual fallback for linking a Telegram group the automatic
// my_chat_member listener (see telegram/accessControl.js'
// handleMyChatMember) missed — most commonly because the bot was added
// to it before this install had that listener at all. There's no Bot API
// call that lists every chat a bot is a member of, so staff supplying
// the chat id directly (visible in Telegram via a bot like @userinfobot,
// or the group's admin settings) is the only way to recover one of those.
app.post('/api/groups/link-telegram', requireAuth, requirePermission('groups'), async (req, res) => {
  const chatId = String(req.body?.tgChatId || '').trim();
  if (!chatId) return res.status(400).json({ error: 'A Telegram chat id is required' });
  if (!requireBotConfigured(res)) return;

  const existing = groups.list().find((g) => String(g.tgChatId) === chatId);
  if (existing) return res.status(409).json({ error: `Already linked to "${existing.name}"` });

  let chat;
  try {
    chat = await getChat(chatId);
  } catch (err) {
    return res.status(400).json({ error: 'Could not find that chat — make sure the bot is a member and the id is correct (e.g. starts with -100)' });
  }
  if (chat.type !== 'group' && chat.type !== 'supergroup') {
    return res.status(400).json({ error: 'That chat is not a group or supergroup' });
  }

  allowChat(chatId);
  const row = groups.create({
    name: chat.title || `Telegram group ${chatId}`,
    level: '',
    mode: 'offline',
    tgChatId: chatId,
    teacherIds: [],
    sessions: [],
    tgInviteLink: '',
  });
  res.status(201).json({ item: withStudentCount(row) });
});

app.delete('/api/groups/:id', requireAuth, requirePermission('groups'), (req, res) => {
  if (!groups.get(req.params.id)) return res.status(404).json({ error: 'Group not found' });
  if (!canManageGroup(req, req.params.id)) return res.status(403).json({ error: 'You are not assigned to this group' });

  const counts = {
    students: students.list().filter((s) => s.groupId === req.params.id).length,
    lessons: lessons.list().filter((l) => l.groupId === req.params.id && !l.baseOnly).length,
    homework: homework.list().filter((h) => h.groupId === req.params.id).length,
  };
  if (counts.students || counts.lessons || counts.homework) {
    const parts = [];
    if (counts.students) parts.push(`${counts.students} student${counts.students === 1 ? '' : 's'}`);
    if (counts.lessons) parts.push(`${counts.lessons} lesson${counts.lessons === 1 ? '' : 's'}`);
    if (counts.homework) parts.push(`${counts.homework} homework assignment${counts.homework === 1 ? '' : 's'}`);
    return res.status(400).json({ error: `Cannot delete: still has ${parts.join(', ')} assigned to it` });
  }
  removeUnusedBaseLessons(req.params.id);
  dismissChat(groups.get(req.params.id)?.tgChatId);
  groups.remove(req.params.id);
  res.status(204).end();
});

// Payment and contact fields are only for roles with the students
// permission — someone without it (e.g. a teacher) still needs the roster
// (name/group) to run their own pages, but not billing or contact details.
// studentPasswordHash never goes out at all, regardless of permission —
// stripped in publicStudentRecord below, not in this list.
const SENSITIVE_STUDENT_FIELDS = ['paymentStatus', 'amountDue', 'discount', 'currency', 'dueDate', 'receiptUrl', 'parentPhone', 'lastContact', 'studentEmail', 'credit', 'archiveReason', 'archiveNote', 'trialCredit', 'trialKept'];
const CURRENCIES = ['UZS', 'USD', 'RUB'];

function isValidHttpUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}
function redactStudent(s) {
  const copy = { ...s };
  for (const field of SENSITIVE_STUDENT_FIELDS) delete copy[field];
  return copy;
}

// students.update() returns the full stored row, password hash included —
// every response that hands a student record back to a client goes
// through here first so that hash never actually leaves the server. The
// raw telegramChatId is stripped the same way — staff see a display handle
// (the @username, or the numeric id only as a last resort) rather than the
// id itself.
function publicStudentRecord(s) {
  const { studentPasswordHash, telegramChatId, telegramUsername, ...rest } = s;
  return {
    ...rest,
    studentTelegramLinked: Boolean(telegramChatId),
    telegramHandle: telegramUsername ? `@${telegramUsername}` : (telegramChatId ? String(telegramChatId) : null),
  };
}

// ---------- Students & payments ----------
// Read is open to any signed-in role — teachers need the roster to monitor
// homework/lessons for their groups, but only *their* groups' roster, not
// the whole academy's (see isScopedToOwnGroups) — and only the fields
// above are redacted unless the requester's role has the students
// permission. Writes stay fully gated by that permission.
app.get('/api/students', requireAuth, (req, res) => {
  const canSeeBilling = hasPermission(req.auth.role, 'students');
  // Archived students are left out everywhere (rosters, counts) except the
  // Students page's Archive filter, which asks for them explicitly.
  const withArchived = req.query.includeArchived === '1' && canSeeBilling;
  const offGroups = inactiveGroupIds();
  let roster = students.list().filter((s) => (withArchived || !isArchived(s)) && !offGroups.has(s.groupId));
  if (isScopedToOwnGroups(req.auth)) {
    const allowed = readableGroupIds(req);
    roster = roster.filter((s) => allowed.has(s.groupId));
  }
  const items = roster.map(publicStudentRecord);
  res.json({ items: canSeeBilling ? items : items.map(redactStudent) });
});

// Full billing/contact detail, so this needs the same permission writes
// already require rather than the redacted-view permission the plain
// GET allows any signed-in role to use.
app.get('/api/students/export', requireAuth, requirePermission('students'), (req, res) => {
  const offGroups = inactiveGroupIds();
  let roster = students.list().filter((s) => !isArchived(s) && !offGroups.has(s.groupId));
  if (isScopedToOwnGroups(req.auth)) {
    const allowed = new Set(assignedGroupIds(req.auth.sub));
    roster = roster.filter((s) => allowed.has(s.groupId));
  }
  const rows = roster.map((s) => {
    const group = groups.get(s.groupId);
    return {
      name: s.name,
      group: group?.name || '',
      level: group?.level || '',
      paymentStatus: s.paymentStatus || '',
      amountDue: s.amountDue || 0,
      discount: s.discount || 0,
      currency: s.currency || '',
      dueDate: s.dueDate || '',
      parentPhone: s.parentPhone || '',
      lastContact: s.lastContact || '',
    };
  });
  sendXlsx(res, 'students.xlsx', [{
    name: 'Students',
    columns: [
      { header: 'Student', key: 'name', width: 24 },
      { header: 'Group', key: 'group', width: 20 },
      { header: 'Level', key: 'level', width: 12 },
      { header: 'Payment status', key: 'paymentStatus', width: 16 },
      { header: 'Amount due', key: 'amountDue', width: 14 },
      { header: 'Discount', key: 'discount', width: 12 },
      { header: 'Currency', key: 'currency', width: 10 },
      { header: 'Due date', key: 'dueDate', width: 14 },
      { header: "Representative's phone", key: 'parentPhone', width: 20 },
      { header: 'Last contact', key: 'lastContact', width: 18 },
    ],
    rows,
  }]);
});


const tashkentTodayIso = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
const addDaysIso = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// Going on a break remembers the day it began. Coming back moves the "paid up
// to" date on by the time away, so the break itself is never billed: what was
// paid past the break start is pushed out by the break's length, and a student
// who was behind simply starts fresh from the day before they return.
const isoDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
// The day the student applied for the break (picked by whoever sets it, today by default).
// Must be a real day and not in the future.
function breakDayError(d) {
  if (d === undefined || d === null || d === '') return '';
  if (!isoDay(d)) return 'Pick a valid date for the break';
  if (d > tashkentTodayIso()) return 'The break cannot start in the future';
  return '';
}

function studyStatusChange(existing, next, explicitDue, requestedSince) {
  const was = isOnBreak(existing) ? 'break' : 'learning';
  const today = tashkentTodayIso();
  if (next === was) {
    // Still on the break: the day it began can be corrected.
    if (next === 'break' && isoDay(requestedSince)) return { studyStatus: 'break', breakSince: requestedSince };
    return { studyStatus: next };
  }
  if (next === 'break') return { studyStatus: 'break', breakSince: isoDay(requestedSince) ? requestedSince : today };
  const out = { studyStatus: 'learning', breakSince: '' };
  // The finished break is remembered: lessons on those days are not taken from the student's package.
  if (isoDay(existing.breakSince)) out.pauses = [...(existing.pauses || []), { from: existing.breakSince, to: today }];
  const due = existing.dueDate;
  const since = existing.breakSince;
  if ((explicitDue === undefined || explicitDue === existing.dueDate) && /^\d{4}-\d{2}-\d{2}$/.test(due || '') && /^\d{4}-\d{2}-\d{2}$/.test(since || '')) {
    const away = Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86400000));
    out.dueDate = due >= since ? addDaysIso(due, away) : addDaysIso(today, -1);
  }
  return out;
}

app.post('/api/students', requireAuth, requirePermission('students'), (req, res) => {
  const { name, groupId, paymentStatus, amountDue, discount, currency, dueDate, receiptUrl, parentPhone, lastContact, isTrial, studyStatus, breakSince } = req.body || {};
  if (!name || !groupId) return res.status(400).json({ error: 'Name and group are required' });
  if (!requireManageableGroup(req, groupId, res)) return;
  if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus)) {
    return res.status(400).json({ error: `paymentStatus must be one of: ${PAYMENT_STATUSES.join(', ')}` });
  }
  if (currency && !CURRENCIES.includes(currency)) {
    return res.status(400).json({ error: `currency must be one of: ${CURRENCIES.join(', ')}` });
  }
  if (receiptUrl && !isValidHttpUrl(receiptUrl)) {
    return res.status(400).json({ error: 'Enter a valid receipt URL' });
  }
  if (studyStatus && !STUDY_STATUSES.includes(studyStatus)) {
    return res.status(400).json({ error: `studyStatus must be one of: ${STUDY_STATUSES.join(', ')}` });
  }
  if (breakDayError(breakSince)) return res.status(400).json({ error: breakDayError(breakSince) });
  const row = students.create({
    name,
    groupId,
    paymentStatus: paymentStatus || 'pending',
    amountDue: Number(amountDue) || 0,
    discount: Number(discount) || 0,
    currency: currency || 'UZS',
    dueDate: dueDate || '',
    receiptUrl: receiptUrl || '',
    parentPhone: parentPhone || '',
    lastContact: lastContact || '',
    isTrial: Boolean(isTrial),
    studyStatus: studyStatus === 'break' ? 'break' : 'learning',
    breakSince: studyStatus === 'break' ? (isoDay(breakSince) ? breakSince : tashkentTodayIso()) : '',
    // Who added the student: the Finance section pays "per student added" from this.
    createdBy: req.auth.sub,
  });
  if (row.paymentStatus === 'overdue') {
    createNotification({ type: 'payment_overdue', meta: { studentId: row.id, studentName: row.name, amountDue: row.amountDue }, actorId: req.auth.sub });
  }
  res.status(201).json({ item: publicStudentRecord(row) });
});

app.patch('/api/students/:id', requireAuth, requirePermission('students'), async (req, res) => {
  const existing = students.get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Student not found' });
  if (!canManageGroup(req, existing.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  const fields = ['name', 'groupId', 'paymentStatus', 'amountDue', 'discount', 'currency', 'dueDate', 'receiptUrl', 'parentPhone', 'lastContact', 'isTrial', 'studyStatus'];
  const patch = {};
  for (const f of fields) if (req.body?.[f] !== undefined) patch[f] = req.body[f];
  if (patch.groupId && !requireManageableGroup(req, patch.groupId, res)) return;
  if (patch.paymentStatus && !PAYMENT_STATUSES.includes(patch.paymentStatus)) {
    return res.status(400).json({ error: `paymentStatus must be one of: ${PAYMENT_STATUSES.join(', ')}` });
  }
  if (patch.currency && !CURRENCIES.includes(patch.currency)) {
    return res.status(400).json({ error: `currency must be one of: ${CURRENCIES.join(', ')}` });
  }
  if (patch.receiptUrl && !isValidHttpUrl(patch.receiptUrl)) {
    return res.status(400).json({ error: 'Enter a valid receipt URL' });
  }
  // An edit form that was opened before a payment was recorded still holds the old date and status: it must not undo the payment.
  // A date the person changed on purpose (the dashboard says so with dueDateEdited) is always accepted and remembered as theirs, so
  // neither this guard nor the bot's daily check puts the payment's date back.
  if (patch.dueDate !== undefined && req.body?.dueDateEdited === true) {
    if (patch.dueDate !== existing.dueDate) patch.dueDateManualAt = new Date().toISOString();
  } else if (patch.dueDate !== undefined && staleDueDate(existing, patch.dueDate)) {
    delete patch.dueDate; delete patch.paymentStatus; delete patch.amountDue;
  }
  if (patch.amountDue !== undefined) patch.amountDue = Number(patch.amountDue) || 0;
  if (patch.discount !== undefined) patch.discount = Number(patch.discount) || 0;
  if (patch.isTrial !== undefined) patch.isTrial = Boolean(patch.isTrial);
  const wantedBreakDay = req.body?.breakSince;
  if (breakDayError(wantedBreakDay)) return res.status(400).json({ error: breakDayError(wantedBreakDay) });
  if (patch.studyStatus !== undefined || wantedBreakDay) {
    const next = patch.studyStatus !== undefined ? patch.studyStatus : (isOnBreak(existing) ? 'break' : 'learning');
    if (!STUDY_STATUSES.includes(next)) {
      return res.status(400).json({ error: `studyStatus must be one of: ${STUDY_STATUSES.join(', ')}` });
    }
    Object.assign(patch, studyStatusChange(existing, next, patch.dueDate, wantedBreakDay));
  }
  const updated = students.update(req.params.id, patch);
  if (patch.paymentStatus === 'overdue' && existing.paymentStatus !== 'overdue') {
    createNotification({ type: 'payment_overdue', meta: { studentId: updated.id, studentName: updated.name, amountDue: updated.amountDue }, actorId: req.auth.sub });
  }
  // Flow 4 — a payment edit that pushes dueDate forward restores Telegram
  // group access right away, same as any other trigger the spec expects
  // (this app has no separate payment-provider webhook, so a staff
  // member confirming a payment here *is* the reactivation trigger).
  if (patch.dueDate !== undefined) {
    try {
      await reactivateIfPaid(updated, existing.telegramAccessStatus);
    } catch (err) {
      console.error('Telegram reactivation failed:', err.message);
    }
  }
  res.json({ item: publicStudentRecord(updated) });
});

app.delete('/api/students/:id', requireAuth, requirePermission('students'), (req, res) => {
  const existing = students.get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Student not found' });
  if (!canManageGroup(req, existing.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  students.remove(req.params.id);
  res.status(204).end();
});

// ---------- Telephony (Utel click-to-call) ----------
// Any signed-in staff member can trigger a call — they can only reach this
// route with a phone number the frontend already showed them (the
// representative's number on the Students page, itself gated by the
// students permission), so no extra permission check is needed here.
app.post('/api/telephony/call', requireAuth, async (req, res) => {
  const { phone } = req.body || {};
  if (!phone) return res.status(400).json({ error: 'A phone number is required' });
  if (!isUtelConfigured()) {
    return res.status(503).json({ error: 'Utel is not connected yet — ask an administrator to set it up' });
  }
  const me = findById(req.auth.sub);
  if (!me?.sipExtension) {
    return res.status(400).json({ error: 'Set your internal phone extension in Team & Roles before calling' });
  }
  try {
    await requestCallback({ phone, sipExtension: me.sipExtension });
    res.json({ ok: true });
  } catch (err) {
    if (err.message === 'unauthorized') {
      console.error('Utel callback failed: connection expired');
      return res.status(502).json({ error: 'Utel connection expired — ask an administrator to reconnect it' });
    }
    console.error('Utel callback failed:', err.message);
    res.status(502).json({ error: err.message || 'Could not reach Utel — try again in a moment' });
  }
});

// Hands the signed-in user their own SIP registration details (extension +
// its SIP password, and the WebSocket server to register with) so the
// browser can place calls directly — no MicroSIP, no REST originate hop.
// Deliberately scoped to "my own" credentials only: there is no endpoint
// that returns another account's SIP password.
app.get('/api/telephony/sip-credentials', requireAuth, async (req, res) => {
  const status = getUtelStatus();
  if (!status.configured) {
    return res.status(503).json({ error: 'Utel is not connected yet — ask an administrator to set it up' });
  }
  const me = findById(req.auth.sub);
  if (!me?.sipExtension || !me?.sipPassword) {
    return res.status(400).json({ error: 'Set your internal phone extension and SIP password in Team & Roles before calling' });
  }
  // Best-effort — Utel's documented "parameters needed for socket
  // connection" endpoint. If it fails, fall back to the WS URI pattern
  // from their docs rather than blocking the call outright.
  const socketInfo = await getSocketInfo().catch((err) => ({ error: err.message }));
  res.json({
    domain: status.domain,
    wsUri: `wss://${status.domain}:8089`,
    extension: me.sipExtension,
    password: me.sipPassword,
    socketInfo,
  });
});

// Read-only diagnostic for "Allocation failed" / calls that won't place, or
// for checking whether an extension is already provisioned before handing
// it to someone — team-permission gated since it exposes PBX routing
// configuration, not just one account's own data. Defaults to the caller's
// own extension; ?extension=NNN checks any extension (e.g. to confirm one
// is free before assigning it to a new phone/device).
app.get('/api/telephony/diagnose', requireAuth, requirePermission('team'), async (req, res) => {
  const me = findById(req.auth.sub);
  const extension = req.query.extension || me?.sipExtension;
  if (!extension) {
    return res.status(400).json({ error: 'Set your internal phone extension in Team & Roles first, or pass ?extension=' });
  }
  try {
    const report = await diagnoseOutboundCalling(extension);
    res.json(report);
  } catch (err) {
    res.status(502).json({ error: err.message || 'Could not reach Utel' });
  }
});

// Scans a range of extension numbers (default 20, capped at 50 per call)
// to find ones with no ps-user provisioned yet — so a new extension can be
// assigned without guessing numbers one at a time.
app.get('/api/telephony/find-free-extension', requireAuth, requirePermission('team'), async (req, res) => {
  const start = parseInt(req.query.start, 10) || 103;
  const span = Math.min(parseInt(req.query.count, 10) || 20, 50);
  const numbers = Array.from({ length: span }, (_, i) => start + i);
  try {
    const results = await findFreeExtensions(numbers);
    res.json({ results });
  } catch (err) {
    res.status(502).json({ error: err.message || 'Could not reach Utel' });
  }
});

// Provisions a brand-new extension on Utel's PBX — a number that came
// back "available" from find-free-extension has no account yet, so a
// phone can't register to it until one is created here.
app.post('/api/telephony/extensions', requireAuth, requirePermission('team'), async (req, res) => {
  const { number, title, password } = req.body || {};
  if (!number || !password) {
    return res.status(400).json({ error: 'A number and password are both required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  try {
    const created = await createExtension({ number, title: title || `Extension ${number}`, password });
    res.status(201).json(created);
  } catch (err) {
    res.status(502).json({ error: err.message || 'Could not reach Utel' });
  }
});

// Used by the Students page's message button to jump straight into a chat
// with that student — finds (or lazily creates) the conversation so staff
// can reach out first, not just reply once a student has written in.
// Requires both permissions since it's a students-page action that lands
// in the messages inbox.
app.post('/api/students/:id/conversation', requireAuth, requirePermission('students'), requirePermission('messages'), (req, res) => {
  const student = students.get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  const conversation = findOrCreateConversation('student', student.id);
  res.json({ id: conversation.id });
});

app.post('/api/students/:id/student-login', requireAuth, requirePermission('students'), (req, res) => {
  const { email } = req.body || {};
  const student = students.get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  if (!email || !email.includes('@')) return res.status(400).json({ error: 'A valid email is required' });
  const taken = students.list().some((s) => s.id !== student.id && s.studentEmail?.toLowerCase() === email.toLowerCase());
  if (taken) return res.status(400).json({ error: 'That email is already used for another student login' });

  const password = generatePassword();
  const studentPasswordHash = bcrypt.hashSync(password, 10);
  students.update(student.id, { studentEmail: email, studentPasswordHash });
  createNotification({ type: 'login_created', meta: { role: 'student', studentId: student.id, studentName: student.name, email }, actorId: req.auth.sub });
  res.status(201).json({ email, password });
});

// Directly sets a student's Telegram link fields — for staff correcting a
// bad link (wrong chat id, a changed username), or for linking a student
// who already has a verified Telegram identity from elsewhere (e.g. a
// migration from another system) without making them run through Mini App
// self-registration again. Bypasses initialAccessStatus()'s "never set
// overdue on first link" rule since the caller is asserting the status
// directly, not linking for the first time.
app.post('/api/students/:id/telegram-link', requireAuth, requirePermission('students'), (req, res) => {
  const student = students.get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  const { telegramChatId, telegramUsername, telegramAccessStatus } = req.body || {};
  const patch = {};
  if (telegramChatId !== undefined) patch.telegramChatId = telegramChatId ? String(telegramChatId) : null;
  if (telegramUsername !== undefined) patch.telegramUsername = telegramUsername || null;
  if (telegramAccessStatus !== undefined) {
    if (telegramAccessStatus !== null && !['active', 'overdue', 'revoked'].includes(telegramAccessStatus)) {
      return res.status(400).json({ error: "telegramAccessStatus must be 'active', 'overdue', 'revoked', or null" });
    }
    patch.telegramAccessStatus = telegramAccessStatus;
  }
  res.json({ item: publicStudentRecord(students.update(student.id, patch)) });
});

// ---------- Admission approval (self-registered-via-bot students awaiting review) ----------
// A student self-registering through the Telegram bot with no existing
// staff-entered record (server/telegram/routes.js' /register) lands with
// admissionStatus:'pending' — not yet let into the actual Telegram group
// (no invite link issued, and the join-request flow declines them too, see
// accessControl.js) until an account with the 'admissions' permission
// admits or rejects them here. A student entered directly by staff, or one
// who matched an existing staff-entered name, never gets this field set at
// all and is unaffected by any of this.
app.post('/api/students/:id/admit', requireAuth, requirePermission('admissions'), async (req, res) => {
  const student = students.get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  if (student.admissionStatus !== 'pending') return res.status(400).json({ error: 'This student is not awaiting admission' });

  const updated = students.update(student.id, { admissionStatus: 'approved' });
  const group = groups.get(student.groupId);

  if (student.telegramChatId) {
    if (group?.mode === 'online' && group.tgChatId) {
      // Pending online students never got the usual one-time join link —
      // issue it now that they're approved.
      try {
        const link = await createOneTimeInviteLink(group.tgChatId, `Admit ${student.id}`);
        await sendMessageWithUrlButton(student.telegramChatId, "✅ You've been admitted! Tap to join your group.", 'Join group', link.invite_link);
      } catch (err) {
        console.error(`Could not create/send the admission invite link for student ${student.id}:`, err.message);
      }
    } else {
      await sendMessageWithAppButton(student.telegramChatId, "✅ You've been admitted to the academy.", 'Open Toshqondiy Academy');
    }
  }

  res.json({ item: publicStudentRecord(updated) });
});

app.post('/api/students/:id/reject', requireAuth, requirePermission('admissions'), async (req, res) => {
  const student = students.get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  if (!canManageGroup(req, student.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  if (student.admissionStatus !== 'pending') return res.status(400).json({ error: 'This student is not awaiting admission' });

  if (student.telegramChatId) {
    await sendMessageWithAppButton(
      student.telegramChatId,
      '❌ Your registration was not approved. Contact the academy if you think this is a mistake.',
      'Open Toshqondiy Academy',
    ).catch(() => {});
    // Best-effort only — a pending student normally never actually made it
    // into the Telegram group (no invite link was ever issued, and the
    // join-request flow declines them), but this covers any edge case
    // where they ended up in it some other way.
    const group = groups.get(student.groupId);
    if (group?.tgChatId) {
      try {
        await kickMember(group.tgChatId, student.telegramChatId);
      } catch {
        // Not worth retrying or blocking the rejection on — they were
        // never legitimately admitted either way.
      }
    }
  }

  students.remove(student.id);
  res.status(204).end();
});

// Every role except one marked `unscoped` (Administrator, by default —
// but any role can carry this flag, so it isn't tied to that specific
// id) only sees/manages groups, students, lessons, homework, materials,
// and ratings for the groups they're personally assigned to teach
// (Group.teacherIds) — regardless of which permission checkboxes a role
// happens to also have. Holding the 'groups' or 'students' permission
// only controls whether a role can *use* those pages at all; it no
// longer implies academy-wide visibility on its own — a role meant to
// see everyone (like Sales Manager) must be marked `unscoped` instead,
// via the "Full access to all groups" toggle on its role.
function isScopedToOwnGroups(auth) {
  return !isUnscopedRole(auth.role);
}
function assignedGroupIds(userId) {
  return groups.list().filter((g) => (g.teacherIds || []).includes(userId)).map((g) => g.id);
}
function canManageGroup(req, groupId) {
  return !isScopedToOwnGroups(req.auth) || assignedGroupIds(req.auth.sub).includes(groupId);
}

// Groups where this user is the assistant ("support teacher"). It does not depend on teacherIds.
function assistantGroupIds(userId) {
  return groups.list().filter((g) => g.assistant?.staffId === userId).map((g) => g.id);
}
// The groups a user may work with in Homework: a Set, or null for every group.
//   homework         -> their own groups (teacherIds), or all groups when the role is unscoped
//   homeworkSupport  -> the groups where they are the assistant
// A role with both gets the union; a role with neither gets an empty set.
function homeworkGroupIds(req) {
  const role = req.auth.role;
  const out = new Set();
  if (hasPermission(role, 'homework')) {
    if (!isScopedToOwnGroups(req.auth)) return null;
    assignedGroupIds(req.auth.sub).forEach((id) => out.add(id));
  }
  if (hasPermission(role, 'homeworkSupport')) assistantGroupIds(req.auth.sub).forEach((id) => out.add(id));
  return out;
}
function canManageHomework(req, groupId) {
  const set = homeworkGroupIds(req);
  return set === null || set.has(groupId);
}
// What a scoped role may read of groups and students: its own groups, plus (read-only) the groups it assists when it holds homeworkSupport.
function readableGroupIds(req) {
  const ids = new Set(assignedGroupIds(req.auth.sub));
  if (hasPermission(req.auth.role, 'homeworkSupport')) assistantGroupIds(req.auth.sub).forEach((id) => ids.add(id));
  return ids;
}

// ---------- Topics (read: any signed-in role · write: topics permission) ----------
// A reusable bank of lesson topics so a teacher picks one instead of
// retyping the same topic text for every period/group. Shared/global —
// not scoped per teacher or per group, since the point is reuse across
// everyone teaching the same level. `level` is optional free text
// matching Group.level; a topic with no level is offered for any group.
app.get('/api/topics', requireAuth, (req, res) => {
  const items = [...topics.list()].sort((a, b) => a.name.localeCompare(b.name));
  res.json({ items });
});

app.post('/api/topics', requireAuth, requirePermission('topics'), (req, res) => {
  const { name, level } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required' });
  const row = topics.create({ name: String(name).trim(), level: level ? String(level).trim() : '' });
  res.status(201).json({ item: row });
});

app.patch('/api/topics/:id', requireAuth, requirePermission('topics'), (req, res) => {
  if (!topics.get(req.params.id)) return res.status(404).json({ error: 'Topic not found' });
  const { name, level } = req.body || {};
  const patch = {};
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ error: 'Name is required' });
    patch.name = String(name).trim();
  }
  if (level !== undefined) patch.level = String(level).trim();
  res.json({ item: topics.update(req.params.id, patch) });
});

app.delete('/api/topics/:id', requireAuth, requirePermission('topics'), (req, res) => {
  if (!topics.get(req.params.id)) return res.status(404).json({ error: 'Topic not found' });
  topics.remove(req.params.id);
  res.json({ ok: true });
});

// ---------- Lessons & materials (read/write: lessons permission, scoped to assigned groups) ----------
app.get('/api/lessons', requireAuth, requirePermission('lessons'), (req, res) => {
  const offGroups = inactiveGroupIds();
  let items = lessons.list().filter((l) => !offGroups.has(l.groupId));
  if (isScopedToOwnGroups(req.auth)) {
    const allowed = new Set(assignedGroupIds(req.auth.sub));
    items = items.filter((l) => allowed.has(l.groupId));
  }
  res.json({ items });
});

app.get('/api/lessons/export', requireAuth, requirePermission('lessons'), (req, res) => {
  const offGroups = inactiveGroupIds();
  let items = lessons.list().filter((l) => !l.baseOnly && !offGroups.has(l.groupId));
  if (isScopedToOwnGroups(req.auth)) {
    const allowed = new Set(assignedGroupIds(req.auth.sub));
    items = items.filter((l) => allowed.has(l.groupId));
  }
  const summaryRows = items.map((l) => {
    const roster = students.list().filter((s) => s.groupId === l.groupId && !isArchived(s));
    const records = roster.map((s) => l.attendance?.[s.id]);
    const present = records.filter((r) => r?.present === true).length;
    const absent = records.filter((r) => r?.present === false).length;
    return {
      period: l.period,
      topic: l.topic,
      group: groups.get(l.groupId)?.name || '',
      status: l.status,
      materials: (l.materials || []).length,
      present,
      absent,
      notMarked: roster.length - present - absent,
    };
  });
  const attendanceRows = [];
  for (const l of items) {
    const groupName = groups.get(l.groupId)?.name || '';
    const roster = students.list().filter((s) => s.groupId === l.groupId && !isArchived(s));
    for (const s of roster) {
      const record = l.attendance?.[s.id];
      const rating = l.ratings?.[s.id];
      attendanceRows.push({
        period: l.period,
        topic: l.topic,
        group: groupName,
        student: s.name,
        attendance: record ? (record.present ? 'Present' : 'Absent') : 'Not marked',
        rating: rating?.stars || '',
      });
    }
  }
  sendXlsx(res, 'lessons.xlsx', [
    {
      name: 'Lessons',
      columns: [
        { header: 'Period', key: 'period', width: 16 },
        { header: 'Topic', key: 'topic', width: 28 },
        { header: 'Group', key: 'group', width: 20 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Materials', key: 'materials', width: 10 },
        { header: 'Present', key: 'present', width: 10 },
        { header: 'Absent', key: 'absent', width: 10 },
        { header: 'Not marked', key: 'notMarked', width: 12 },
      ],
      rows: summaryRows,
    },
    {
      name: 'Attendance',
      columns: [
        { header: 'Period', key: 'period', width: 16 },
        { header: 'Topic', key: 'topic', width: 28 },
        { header: 'Group', key: 'group', width: 20 },
        { header: 'Student', key: 'student', width: 24 },
        { header: 'Attendance', key: 'attendance', width: 14 },
        { header: 'Rating', key: 'rating', width: 10 },
      ],
      rows: attendanceRows,
    },
  ]);
});


app.post('/api/lessons', requireAuth, requirePermission('lessons'), (req, res) => {
  const { period, topic, groupId, status, date } = req.body || {};
  if (!period || !topic || !groupId) return res.status(400).json({ error: 'Period, topic, and group are required' });
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Enter a valid date' });
  if (!requireManageableGroup(req, groupId, res)) return;
  // The date is what ties attendance to a day on the timetable board.
  const row = lessons.create({ period, topic, groupId, date: date || todayIso(), materials: [], attendance: {}, ratings: {}, status: status === 'published' ? 'published' : 'draft' });
  notifyGroup(row.groupId, `📚 New lesson: "${row.topic}"${row.period ? ` — ${row.period}` : ''}`);
  res.status(201).json({ item: row });
});

app.patch('/api/lessons/:id', requireAuth, requirePermission('lessons'), (req, res) => {
  const existing = lessons.get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Lesson not found' });
  if (!canManageGroup(req, existing.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  const { period, topic, groupId, status, date } = req.body || {};
  const patch = {};
  if (date !== undefined) {
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Enter a valid date' });
    patch.date = date;
  }
  if (period !== undefined) patch.period = period;
  if (topic !== undefined) patch.topic = topic;
  if (groupId !== undefined) {
    if (!requireManageableGroup(req, groupId, res)) return;
    patch.groupId = groupId;
  }
  if (status !== undefined) patch.status = status === 'published' ? 'published' : 'draft';
  // A lesson seeded from a base becomes a real lesson the moment it gets a
  // date or is published: from then on students see it and the group is told.
  const starting = existing.baseOnly && (patch.date || patch.status === 'published');
  if (starting) patch.baseOnly = false;
  const updated = lessons.update(req.params.id, patch);
  if (starting) notifyGroup(updated.groupId, `📚 New lesson: "${updated.topic}"${updated.period ? ` — ${updated.period}` : ''}`);
  res.json({ item: updated });
});

app.delete('/api/lessons/:id', requireAuth, requirePermission('lessons'), (req, res) => {
  const record = lessons.get(req.params.id);
  if (!record) return res.status(404).json({ error: 'Lesson not found' });
  if (!canManageGroup(req, record.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  removeFilesFor(record, 'materials');
  lessons.remove(req.params.id);
  res.status(204).end();
});

registerFileRoutes(app, {
  basePath: 'lessons', collection: lessons, fieldName: 'materials', permission: 'lessons',
  canManage: (req, record) => canManageGroup(req, record.groupId),
  onFileAdded: (record, meta) => notifyGroupOfNewMaterial(record, meta, 'lesson material', record.topic),
});

app.patch('/api/lessons/:id/attendance/:studentId', requireAuth, requirePermission('lessons'), (req, res) => {
  const lesson = lessons.get(req.params.id);
  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });
  if (!canManageGroup(req, lesson.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  if (!students.get(req.params.studentId)) return res.status(404).json({ error: 'Student not found' });
  const blocked = attendanceBlock(lesson);
  if (blocked) return res.status(409).json({ error: blocked });

  const attendance = { ...(lesson.attendance || {}) };
  const present = Boolean(req.body?.present);
  attendance[req.params.studentId] = { present, markedAt: new Date().toISOString() };
  const absentNow = newlyAbsent(lesson.attendance, { [req.params.studentId]: attendance[req.params.studentId] });

  const item = lessons.update(req.params.id, { attendance });
  const grp = groups.get(lesson.groupId);
  if (grp && absentNow.length) notifyAbsences(grp, lesson.date || todayIso(), absentNow, req.auth.sub);
  res.json({ item });
});

// Rated per lesson, right alongside attendance, so every student gets a
// score for that specific lesson rather than one overall standing. The
// student record still carries a cached rating/ratedAt (surfaced to the
// student Mini App) which this keeps pointed at whichever lesson
// was rated most recently.
app.patch('/api/lessons/:id/rating/:studentId', requireAuth, requirePermission('ratings'), (req, res) => {
  const lesson = lessons.get(req.params.id);
  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });
  if (!canManageGroup(req, lesson.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  const student = students.get(req.params.studentId);
  if (!student) return res.status(404).json({ error: 'Student not found' });

  const stars = Number(req.body?.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return res.status(400).json({ error: 'stars must be a whole number from 1 to 5' });
  }

  const ratedAt = new Date().toISOString();
  const ratings = { ...(lesson.ratings || {}) };
  ratings[req.params.studentId] = { stars, ratedAt, by: raterOf(groups.get(lesson.groupId), req.auth.sub) };
  const updated = lessons.update(req.params.id, { ratings });
  students.update(student.id, { rating: stars, ratedAt });

  res.json({ item: updated });
});

// Overview's completion stat only ever needs submitted/submittedAt per
// student — a submission's uploaded files and the teacher's comment on it
// are homework-section content and shouldn't leak to a role without that
// permission just because they can see the dashboard. Teacher-provided
// reference attachments are stripped the same way.
function redactHomework(h) {
  const submissions = {};
  for (const [studentId, sub] of Object.entries(h.submissions || {})) {
    submissions[studentId] = { submitted: Boolean(sub.submitted), submittedAt: sub.submittedAt || null };
  }
  return { ...h, submissions, attachments: [] };
}

// ---------- Homework & submissions ----------
// Read is open to any signed-in role — the Overview dashboard's homework
// completion stat needs this regardless of who's looking — but submission
// detail (files/comments) and attachments are redacted unless the
// requester's role has the homework permission. Writes stay fully gated.
app.get('/api/homework', requireAuth, (req, res) => {
  const canSeeHomework = hasPermission(req.auth.role, 'homework') || hasPermission(req.auth.role, 'homeworkSupport');
  const offGroups = inactiveGroupIds();
  let items = homework.list().filter((h) => !offGroups.has(h.groupId));
  if (canSeeHomework) {
    const allowed = homeworkGroupIds(req); // null = every group
    if (allowed) items = items.filter((h) => allowed.has(h.groupId));
  }
  res.json({ items: canSeeHomework ? items : items.map(redactHomework) });
});

app.get('/api/homework/export', requireAuth, requireAnyPermission('homework', 'homeworkSupport'), (req, res) => {
  const offGroups = inactiveGroupIds();
  let items = homework.list().filter((h) => !offGroups.has(h.groupId));
  const allowedGroups = homeworkGroupIds(req); // null = every group
  if (allowedGroups) items = items.filter((h) => allowedGroups.has(h.groupId));
  const summaryRows = items.map((h) => {
    const roster = students.list().filter((s) => s.groupId === h.groupId && !isArchived(s));
    const submittedCount = roster.filter((s) => h.submissions?.[s.id]?.submitted).length;
    return {
      title: h.title,
      topic: h.topic || '',
      group: groups.get(h.groupId)?.name || '',
      assignedDate: h.assignedDate,
      dueDate: h.dueDate,
      totalStudents: roster.length,
      submittedCount,
      completionPct: roster.length ? Math.round((submittedCount / roster.length) * 100) : 0,
    };
  });
  const submissionRows = [];
  for (const h of items) {
    const groupName = groups.get(h.groupId)?.name || '';
    const roster = students.list().filter((s) => s.groupId === h.groupId && !isArchived(s));
    for (const s of roster) {
      const sub = h.submissions?.[s.id];
      submissionRows.push({
        title: h.title,
        group: groupName,
        student: s.name,
        submitted: sub?.submitted ? 'Yes' : 'No',
        submittedAt: sub?.submittedAt || '',
      });
    }
  }
  sendXlsx(res, 'homework.xlsx', [
    {
      name: 'Assignments',
      columns: [
        { header: 'Title', key: 'title', width: 26 },
        { header: 'Topic', key: 'topic', width: 26 },
        { header: 'Group', key: 'group', width: 20 },
        { header: 'Assigned', key: 'assignedDate', width: 14 },
        { header: 'Due', key: 'dueDate', width: 14 },
        { header: 'Total students', key: 'totalStudents', width: 14 },
        { header: 'Submitted', key: 'submittedCount', width: 12 },
        { header: 'Completion %', key: 'completionPct', width: 14 },
      ],
      rows: summaryRows,
    },
    {
      name: 'Submissions',
      columns: [
        { header: 'Title', key: 'title', width: 26 },
        { header: 'Group', key: 'group', width: 20 },
        { header: 'Student', key: 'student', width: 24 },
        { header: 'Submitted', key: 'submitted', width: 12 },
        { header: 'Submitted at', key: 'submittedAt', width: 22 },
      ],
      rows: submissionRows,
    },
  ]);
});


// Same as requireManageableGroup, but with the Homework rules (own groups and/or groups the user assists).
function requireHomeworkGroup(req, groupId, res) {
  const group = requireGroup(groupId, res);
  if (!group) return null;
  if (!canManageHomework(req, groupId)) {
    res.status(403).json({ error: 'You are not assigned to this group' });
    return null;
  }
  return group;
}

app.post('/api/homework', requireAuth, requireAnyPermission('homework', 'homeworkSupport'), (req, res) => {
  const { title, groupId, assignedDate, dueDate, topic } = req.body || {};
  if (!title || !groupId || !assignedDate || !dueDate) {
    return res.status(400).json({ error: 'Title, group, assigned date, and due date are required' });
  }
  if (!requireHomeworkGroup(req, groupId, res)) return;
  const row = homework.create({ title, groupId, assignedDate, dueDate, topic: String(topic || '').trim().slice(0, 300), submissions: {}, attachments: [] });
  notifyGroup(row.groupId, `📝 New assignment: "${row.title}" — due ${row.dueDate}`);
  res.status(201).json({ item: row });
});

app.patch('/api/homework/:id', requireAuth, requireAnyPermission('homework', 'homeworkSupport'), (req, res) => {
  const existing = homework.get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Assignment not found' });
  if (!canManageHomework(req, existing.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  const { title, groupId, assignedDate, dueDate, topic } = req.body || {};
  const patch = {};
  if (title !== undefined) patch.title = title;
  if (topic !== undefined) patch.topic = String(topic || '').trim().slice(0, 300);
  if (assignedDate !== undefined) patch.assignedDate = assignedDate;
  if (dueDate !== undefined) patch.dueDate = dueDate;
  if (groupId !== undefined) {
    if (!requireHomeworkGroup(req, groupId, res)) return;
    patch.groupId = groupId;
  }
  res.json({ item: homework.update(req.params.id, patch) });
});

app.delete('/api/homework/:id', requireAuth, requireAnyPermission('homework', 'homeworkSupport'), (req, res) => {
  const record = homework.get(req.params.id);
  if (!record) return res.status(404).json({ error: 'Assignment not found' });
  if (!canManageHomework(req, record.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  removeFilesFor(record, 'attachments');
  homework.remove(req.params.id);
  res.status(204).end();
});

app.patch('/api/homework/:id/submissions/:studentId', requireAuth, requireAnyPermission('homework', 'homeworkSupport'), (req, res) => {
  const hw = homework.get(req.params.id);
  if (!hw) return res.status(404).json({ error: 'Assignment not found' });
  if (!canManageHomework(req, hw.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
  if (!students.get(req.params.studentId)) return res.status(404).json({ error: 'Student not found' });

  const submissions = { ...(hw.submissions || {}) };
  const current = submissions[req.params.studentId] || { submitted: false, submittedAt: null, files: [], comment: '', commentedAt: null };
  const next = { ...current };

  if (req.body?.submitted !== undefined) {
    const submitted = Boolean(req.body.submitted);
    next.submitted = submitted;
    next.submittedAt = submitted ? (current.submittedAt || new Date().toISOString()) : null;
  }
  // Stars for the homework (1-5; null clears them), with who gave them, for the student card.
  if (req.body?.stars !== undefined) {
    const stars = req.body.stars === null ? null : Number(req.body.stars);
    if (stars !== null && (!Number.isInteger(stars) || stars < 1 || stars > 5)) return res.status(400).json({ error: 'stars must be a whole number from 1 to 5' });
    next.stars = stars;
    next.starsAt = stars ? new Date().toISOString() : null;
    next.starsBy = stars ? raterOf(groups.get(hw.groupId), req.auth.sub) : null;
  }
  if (req.body?.comment !== undefined) {
    next.comment = String(req.body.comment);
    next.commentedAt = new Date().toISOString();
    // Who wrote it, so the teacher and the support teacher can be told apart (older comments have no author).
    next.commentedBy = { id: req.auth.sub, name: findById(req.auth.sub)?.name || '' };
  }

  submissions[req.params.studentId] = next;
  res.json({ item: homework.update(req.params.id, { submissions }) });
});

// Download a file the student uploaded for their submission (teacher review).
app.get('/api/homework/:id/submissions/:studentId/files/:fileId', requireAuth, requireAnyPermission('homework', 'homeworkSupport'), (req, res) => {
  const hw = homework.get(req.params.id);
  if (!hw || !canManageHomework(req, hw.groupId)) return res.status(404).json({ error: 'File not found' });
  const file = hw.submissions?.[req.params.studentId]?.files?.find((f) => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });
  res.download(path.join(UPLOAD_DIR, file.storedName), file.originalName);
});

registerFileRoutes(app, {
  basePath: 'homework', collection: homework, fieldName: 'attachments', permission: ['homework', 'homeworkSupport'],
  canManage: (req, record) => canManageHomework(req, record.groupId),
  onFileAdded: (record, meta) => notifyGroupOfNewMaterial(record, meta, 'homework attachment', record.title),
});

// ---------- Messages (direct chat between staff and a student account) ----------
// One conversation per student login — the academy's staff side is
// a single shared inbox, not per-staff-member threads. A conversation is
// created lazily the first time either side reaches for it.
// A role that isn't unscoped (Teacher, by default) only reaches the chats
// of students in groups it personally teaches — holding the 'messages'
// permission opens the page, not everyone's conversations. Mirrors the
// groups/students scoping above.
function canAccessConversation(req, conversation) {
  if (!isScopedToOwnGroups(req.auth)) return true;
  if (conversation.partyType !== 'student') return false;
  const student = students.get(conversation.partyId);
  return Boolean(student) && assignedGroupIds(req.auth.sub).includes(student.groupId);
}
// Same 404 whether the conversation doesn't exist or the requester just
// can't reach it, so ids can't be probed.
function requireAccessibleConversation(req, res) {
  const conversation = getConversation(req.params.id);
  if (!conversation || !canAccessConversation(req, conversation)) {
    res.status(404).json({ error: 'Conversation not found' });
    return null;
  }
  return conversation;
}

app.get('/api/conversations', requireAuth, requirePermission('messages'), (req, res) => {
  let items = listConversationsForStaff();
  if (isScopedToOwnGroups(req.auth)) {
    const allowed = new Set(assignedGroupIds(req.auth.sub));
    items = items.filter((c) => c.partyType === 'student' && allowed.has(students.get(c.partyId)?.groupId));
  }
  res.json({ items });
});

app.get('/api/conversations/:id/messages', requireAuth, requirePermission('messages'), (req, res) => {
  const conversation = requireAccessibleConversation(req, res);
  if (!conversation) return;
  const items = listMessages(conversation.id);
  markRead(conversation.id, 'staff');
  res.json({ items });
});

app.post('/api/conversations/:id/messages', requireAuth, requirePermission('messages'), (req, res) => {
  const conversation = requireAccessibleConversation(req, res);
  if (!conversation) return;
  const text = (req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Message text is required' });
  const sender = findById(req.auth.sub);
  const message = addMessage(conversation.id, {
    senderType: 'staff', senderId: req.auth.sub, senderName: sender?.name || 'Staff', kind: 'text', text,
  });
  res.status(201).json({ item: message });
});

// One upload route handles both a voice note and a plain file attachment
// — which bubble it renders as is decided by the uploaded mimetype
// (audio/* → voice), not by a separate field the client has to set.
app.post('/api/conversations/:id/messages/file', requireAuth, requirePermission('messages'), upload.single('file'), handleUploadError, (req, res) => {
  const conversation = requireAccessibleConversation(req, res);
  if (!conversation) return;
  if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });
  const sender = findById(req.auth.sub);
  const file = buildFileMeta(req.file);
  const message = addMessage(conversation.id, {
    senderType: 'staff', senderId: req.auth.sub, senderName: sender?.name || 'Staff',
    kind: file.kind === 'audio' ? 'voice' : 'file', file,
  });
  res.status(201).json({ item: message });
});

app.get('/api/conversations/:id/messages/:messageId/file', requireAuth, requirePermission('messages'), (req, res) => {
  const conversation = requireAccessibleConversation(req, res);
  if (!conversation) return;
  const file = getMessageFile(conversation.id, req.params.messageId);
  if (!file || !file.storedName) return res.status(404).json({ error: 'File not found' });
  res.download(path.join(UPLOAD_DIR, file.storedName), file.originalName);
});

// Typing is polled, not pushed — cheap and good enough at this scale, and
// avoids standing up a WebSocket server just for a "…" indicator.
app.post('/api/conversations/:id/typing', requireAuth, requirePermission('messages'), (req, res) => {
  const conversation = requireAccessibleConversation(req, res);
  if (!conversation) return;
  setTyping(conversation.id, 'staff');
  res.status(204).end();
});

app.get('/api/conversations/:id/typing', requireAuth, requirePermission('messages'), (req, res) => {
  const conversation = requireAccessibleConversation(req, res);
  if (!conversation) return;
  res.json({ typing: isTyping(conversation.id, 'party') });
});

// ---------- Events (read/comment: any signed-in role · create: events permission) ----------
// A lightweight announcement board — "a meeting is happening" — visible
// to the whole team, not gated behind a page permission the way
// students/lessons/etc. are. Only the 'events' permission controls who
// can post one; resolving it afterward (done/cancelled) is further
// restricted to that event's own creator or an administrator, checked
// below rather than via requirePermission.
const EVENT_STATUSES = ['done', 'cancelled'];

app.get('/api/events', requireAuth, (req, res) => {
  res.json({ items: listEvents() });
});

app.post('/api/events', requireAuth, requirePermission('events'), (req, res) => {
  const { title, description, when } = req.body || {};
  if (!title || !title.trim()) return res.status(400).json({ error: 'Title is required' });
  const creator = findById(req.auth.sub);
  const row = createEvent({
    title: title.trim(),
    description: description || '',
    when: when || '',
    createdBy: req.auth.sub,
    createdByName: creator?.name || 'Staff',
  });
  res.status(201).json({ item: row });
});

app.post('/api/events/:id/comments', requireAuth, (req, res) => {
  const event = getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  const { text } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: 'Comment text is required' });
  const commenter = findById(req.auth.sub);
  const updated = addEventComment(event.id, { userId: req.auth.sub, userName: commenter?.name || 'Staff', text: text.trim() });
  res.status(201).json({ item: updated });
});

app.patch('/api/events/:id/status', requireAuth, (req, res) => {
  const event = getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  const { status } = req.body || {};
  if (!EVENT_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${EVENT_STATUSES.join(', ')}` });
  }
  const canResolve = event.createdBy === req.auth.sub || isUnscopedRole(req.auth.role);
  if (!canResolve) return res.status(403).json({ error: 'Only the event creator or an administrator can update its status' });
  const resolver = findById(req.auth.sub);
  const updated = setEventStatus(event.id, status, req.auth.sub, resolver?.name || 'Staff');
  res.json({ item: updated });
});

// ---------- Notifications ----------
// 'unscoped'-audience notifications (chat messages, logins, overdue
// payments) still only reach admin/administrator accounts; 'all'-
// audience ones (event announcements) reach every signed-in account —
// listNotificationsFor does that filtering, so this route itself is
// just requireAuth.
app.get('/api/notifications', requireAuth, (req, res) => {
  res.json(listNotificationsFor(req.auth.sub, isUnscopedRole(req.auth.role), req.auth.role === 'administrator'));
});

app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  markNotificationRead(req.params.id, req.auth.sub);
  res.status(204).end();
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  markAllNotificationsRead(req.auth.sub, isUnscopedRole(req.auth.role), req.auth.role === 'administrator');
  res.status(204).end();
});

registerTelegramRoutes(app);
registerBackupRoute(app);
registerOnlineRoutes(app, { canManageGroup });

// What the one-time recalculation of old payments did (and, with ?dryRun=1, what it would do now). Payments permission.
app.get('/api/payments/recalculation', requireAuth, requirePermission('payments'), (req, res) => {
  if (req.query.dryRun === '1') return res.json({ report: recalcPayments({ dryRun: true }) });
  res.json({ report: lastRecalcReport() });
});

// Must run before app.listen so the webhook route (if the bot ends up in
// webhook mode) exists before Telegram can hit it.
startBot(app, { onChatJoinRequest: handleJoinRequest, onMyChatMember: handleMyChatMember, onAddGroupCommand: handleAddGroupCommand, onGroupMessage: handleGroupMessage, onHomeworkMessage: handleHomeworkMessage });

// Payment due dates are date-only and staff don't necessarily open the
// dashboard the moment one passes, so this is the one background timer
// in this app outside the Telegram bot's own polling — an hourly check
// is far more often than needed for day-granularity dates, but cheap
// against this dataset size.
runFixedLessonsMigrationOnce();
applyOverduePayments();
setInterval(applyOverduePayments, 60 * 60 * 1000);
// Lessons that ended with no attendance: managers hear about each one once (checked every few minutes).
sweepUnmarkedLessons();
setInterval(() => { try { sweepUnmarkedLessons(); } catch (err) { console.error('Lesson alert sweep failed:', err.message); } }, 5 * 60 * 1000);

// Telegram group-access daily sweep — 09:00 Asia/Tashkent, only while a
// bot is actually configured (nothing to sweep otherwise) and only once
// an admin has turned it on via Team & Roles (see the settings route
// above — off by default so onboarding can't be interrupted by a fresh
// deploy removing real group members). The enabled check happens inside
// the scheduled callback, not just at startup, so flipping the toggle
// takes effect on the very next 09:00 without a restart.
if (process.env.TELEGRAM_BOT_TOKEN) {
  cron.schedule('0 9 * * *', () => {
    if (!getSetting('telegramAccessSweepEnabled')) return;
    runDailyAccessSweep().catch((err) => console.error('Telegram access sweep failed:', err.message));
  }, { timezone: 'Asia/Tashkent' });
}

// Anything a route throws (a damaged data file, for one) answers as JSON without a stack trace; the details stay in the log.
app.use((err, req, res, next) => {
  console.error(`[error] ${req.method} ${req.path}:`, err.message);
  if (res.headersSent) return next(err);
  res.status(err.status && err.status < 600 ? err.status : 500).json({ error: err.status && err.status < 500 ? err.message : 'Something went wrong on the server' });
});

app.listen(PORT, () => {
  startSalesSync();
  console.log(`Toshqondiy Academy API listening on http://localhost:${PORT}`);
});
