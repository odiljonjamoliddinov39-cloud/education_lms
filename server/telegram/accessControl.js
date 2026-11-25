import { groups, students, tgAccessLog, isArchived, isOnBreak, inactiveGroupIds } from '../entities.js';
import { createNotification } from '../notifications.js';
import { paymentDueDateHeal } from '../payments.js';
import { getSetting, setSetting } from '../settings.js';
import {
  sendMessage, sendMessageWithAppButton, sendMessageWithUrlButton,
  approveJoin, declineJoin, kickMember, migratedChatId,
} from './bot.js';

// How many days after dueDate a student keeps group access with a
// warning before being removed. Single academy, so one global value
// rather than the spec's per-tenant setting.
const GRACE_DAYS = Number(process.env.TELEGRAM_GRACE_DAYS) || 3;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// dueDate already means "the date after which this student owes money" —
// the same fact the spec calls paid_until, just named for the billing UI
// it was built for first. Reused here instead of a second date field that
// could drift out of sync with it.
function isCoveredToday(student) {
  return ISO_DATE.test(student.dueDate || '') && student.dueDate >= todayIso();
}

function isWithinGrace(student) {
  if (!ISO_DATE.test(student.dueDate || '')) return false;
  return todayIso() <= addDays(student.dueDate, GRACE_DAYS);
}

function logAccess({ studentId = null, groupId = null, action, reason = null }) {
  tgAccessLog.create({ studentId, groupId, action, reason });
}

// Flow 1 — called once, right after a student's Telegram chat is linked
// (server/telegram/routes.js' /link-chat). Never returns 'revoked': a
// student who links for the first time already past their grace window
// still gets one overdue cycle — including the warning message — before
// the daily job can remove them, rather than being locked out before
// they ever had a chance to see a warning.
export function initialAccessStatus(student) {
  return isCoveredToday(student) ? 'active' : 'overdue';
}

function studentByChatId(chatId) {
  return students.list().find((s) => String(s.telegramChatId) === String(chatId)) || null;
}

function groupByChatId(chatId) {
  return groups.list().find((g) => String(g.tgChatId) === String(chatId)) || null;
}

// Flow 2 — bot.on('chat_join_request', handleJoinRequest). Every branch
// logs, and the decline message is sent immediately (Telegram only lets a
// bot message someone who just made a join request for 5 minutes), not
// queued for later.
export async function handleJoinRequest(ctx) {
  const request = ctx.chatJoinRequest;
  if (!request) return;
  const chatId = request.chat.id;
  const fromId = request.from.id;

  const group = groupByChatId(chatId);
  if (!group) return; // Not one of our groups — ignore and don't log noise for it.

  const student = studentByChatId(fromId);

  if (!student) {
    await safeDecline(chatId, fromId);
    await sendMessageWithAppButton(fromId, 'Register in the mini app first, then use this link again.', 'Open Toshqondiy Academy');
    logAccess({ groupId: group.id, action: 'join_declined', reason: 'unknown_user' });
    return;
  }

  if (student.groupId !== group.id) {
    await safeDecline(chatId, fromId);
    await sendMessage(fromId, 'This link is for another group — check the link for your own group.');
    logAccess({ studentId: student.id, groupId: group.id, action: 'join_declined', reason: 'wrong_group' });
    return;
  }

  if (student.admissionStatus === 'pending') {
    await safeDecline(chatId, fromId);
    await sendMessageWithAppButton(fromId, 'Your registration is still awaiting admin approval. You’ll be notified once it’s reviewed.', 'Open Toshqondiy Academy');
    logAccess({ studentId: student.id, groupId: group.id, action: 'join_declined', reason: 'pending_admission' });
    return;
  }

  if (!isCoveredToday(student)) {
    await safeDecline(chatId, fromId);
    await sendMessageWithAppButton(fromId, 'Payment is due before you can join the group.', 'Pay in the app');
    logAccess({ studentId: student.id, groupId: group.id, action: 'join_declined', reason: 'not_paid' });
    return;
  }

  try {
    await approveJoin(chatId, fromId);
    logAccess({ studentId: student.id, groupId: group.id, action: 'join_approved' });
  } catch (err) {
    const migrated = await handleGroupCallFailure(err, group, () => approveJoin(group.tgChatId, fromId));
    logAccess({
      studentId: student.id, groupId: group.id,
      action: migrated ? 'join_approved' : 'notify_failed',
      reason: migrated ? null : err.message,
    });
  }
}

async function safeDecline(chatId, userId) {
  try {
    await declineJoin(chatId, userId);
  } catch {
    // Nothing more we can do — the request either already resolved itself
    // (user cancelled) or the bot has a permissions problem the revoke
    // step's own error handling will surface.
  }
}

// A group call failing with migrate_to_chat_id means the group converted
// from a basic group to a supergroup — the fix is to persist the new id
// and retry the same call once, not to treat it as a real failure.
async function handleGroupCallFailure(err, group, retry) {
  const newChatId = migratedChatId(err);
  if (newChatId) {
    groups.update(group.id, { tgChatId: String(newChatId) });
    group.tgChatId = String(newChatId);
    await retry();
    return true;
  }
  if (err?.response?.description?.toLowerCase().includes('not enough rights')) {
    createNotification({
      type: 'telegram_access_error',
      meta: { groupId: group.id, groupName: group.name, reason: err.message },
    });
  }
  return false;
}

// Flow 5 — bot.on('my_chat_member', handleMyChatMember). Fires whenever
// the bot's own membership status in a chat changes. Previously the only
// way a Group ever got linked to a Telegram chat was staff manually
// pasting the chat id in after creating the group by hand — now, being
// added to a group/supergroup chat the system doesn't already know about
// auto-creates a Group for it (named after the chat's title), so staff
// just have to be added as an admin like normal. Only reacts to the
// "wasn't in the chat, now is" transition — promotions (member ->
// administrator) and anything else are ignored, since the bot was
// already in the chat for those.
export function handleMyChatMember(ctx) {
  const update = ctx.myChatMember;
  if (!update) return;
  const chat = update.chat;
  if (chat.type !== 'group' && chat.type !== 'supergroup') return;

  const MEMBER_STATUSES = ['member', 'administrator', 'creator'];
  const wasIn = MEMBER_STATUSES.includes(update.old_chat_member?.status);
  const isIn = MEMBER_STATUSES.includes(update.new_chat_member?.status);
  if (wasIn || !isIn) return;

  linkChatAsGroup(chat, { explicit: true }); // Re-adding the bot is deliberate.
}

// Creates a Group for a Telegram chat the system doesn't know about yet.
// Returns { group, created } — created is false when a Group is already
// linked to that chat id, in which case nothing is touched.
//
// A chat whose group staff deleted is remembered (see dismissChat) so the
// automatic paths don't resurrect it the next time someone writes there;
// `explicit` (a staff member asking for it by name) overrides that.
function linkChatAsGroup(chat, { explicit = false } = {}) {
  const chatId = String(chat.id);
  const existing = groupByChatId(chatId);
  if (existing) return { group: existing, created: false };
  if (explicit) undismissChat(chatId);
  else if (dismissedChats().includes(chatId)) return { group: null, created: false };

  const row = groups.create({
    name: chat.title || `Telegram group ${chatId}`,
    level: '',
    mode: 'offline',
    tgChatId: chatId,
    teacherIds: [],
    sessions: [],
    tgInviteLink: '',
  });
  logAccess({ groupId: row.id, action: 'group_auto_created' });
  createNotification({ type: 'telegram_group_added', meta: { groupId: row.id, groupName: row.name } });
  return { group: row, created: true };
}

// Flow 6 — bot.command('addgroup', handleAddGroupCommand). Manual trigger
// for a group the automatic listener above missed (typically the bot was
// added before this install listened for my_chat_member at all — Telegram
// has no call that lists every chat a bot is in, so those can't be found
// from the server side). Sent from inside the group itself, so the chat's
// id and title come straight from the message — nothing to look up or
// type. Limited to that chat's admins so a regular member can't create
// groups in the system.
export async function handleAddGroupCommand(ctx) {
  const chat = ctx.chat;
  if (chat.type !== 'group' && chat.type !== 'supergroup') {
    return ctx.reply('Send /addgroup inside the group you want to add.');
  }

  try {
    const member = await ctx.getChatMember(ctx.from.id);
    if (!['administrator', 'creator'].includes(member.status)) {
      return ctx.reply('Only a group admin can add this group.');
    }
  } catch {
    return ctx.reply("Couldn't verify your admin status here — try again in a moment.");
  }

  const { group, created } = linkChatAsGroup(chat, { explicit: true });
  if (!created) return ctx.reply(`This group is already in the system as "${group.name}".`);
  return ctx.reply(`✅ Added "${group.name}" to the system. Staff can now set its level and teacher.`);
}

// Flow 7 — bot.on('message', handleGroupMessage). A bot that's an admin in
// a group (or has privacy mode off) is sent every message there, so the
// first message in a group the system doesn't know yet registers it —
// this is what recovers groups the bot was added to before the
// my_chat_member listener existed, with nothing for staff to type. Never
// blocks other handlers (always calls next()).
export async function handleGroupMessage(ctx, next) {
  try {
    const msg = ctx.message;
    const chat = ctx.chat;
    if (msg && chat && (chat.type === 'group' || chat.type === 'supergroup')) {
      if (msg.migrate_to_chat_id) {
        // Old basic-group id announcing its upgrade — the new supergroup
        // id is handled below, via migrate_from_chat_id.
      } else if (msg.migrate_from_chat_id) {
        const old = groupByChatId(msg.migrate_from_chat_id);
        if (old) groups.update(old.id, { tgChatId: String(chat.id) });
        else linkChatAsGroup(chat);
      } else {
        linkChatAsGroup(chat);
      }
    }
  } catch (err) {
    console.error('Could not auto-register a Telegram group from a message:', err.message);
  }
  return next();
}

function dismissedChats() {
  return getSetting('telegramDismissedChats') || [];
}
function undismissChat(chatId) {
  const list = dismissedChats();
  if (list.includes(chatId)) setSetting('telegramDismissedChats', list.filter((id) => id !== chatId));
}
// Called when staff delete a group, so a chat they deliberately removed
// isn't re-registered by the next message in it.
export function dismissChat(chatId) {
  const id = String(chatId || '');
  if (!id) return;
  const list = dismissedChats();
  if (!list.includes(id)) setSetting('telegramDismissedChats', [...list, id]);
}
export function allowChat(chatId) {
  undismissChat(String(chatId || ''));
}

// Flow 3 — run once a day (see index.js' cron wiring). Idempotent by
// construction: each step only acts on students still in the status it
// reads, so a second run the same day finds nothing left to warn or
// remove and does nothing.
export async function runDailyAccessSweep() {
  const today = todayIso();
  // Nobody in an inactive group is warned or removed: the system leaves it alone.
  const offGroups = inactiveGroupIds();

  // Step 0: a student whose paid-until date was overwritten with one from before their latest payment gets the date the payment
  // gave back, so nobody paid up is warned or removed because of it.
  for (const student of students.list()) {
    const last = paymentDueDateHeal(student);
    if (!last) continue;
    students.update(student.id, { dueDate: last.dueAfter, credit: last.creditAfter ?? student.credit ?? 0, paymentStatus: student.paymentStatus === 'overdue' ? 'pending' : student.paymentStatus });
    logAccess({ studentId: student.id, groupId: student.groupId, action: 'due_date_restored', reason: `${student.dueDate} -> ${last.dueAfter}` });
    if (student.telegramAccessStatus === 'overdue') students.update(student.id, { telegramAccessStatus: 'active' });
  }

  // Step 1: active -> overdue, one warning, still in the group.
  for (const student of students.list()) {
    if (offGroups.has(student.groupId)) continue;
    if (isArchived(student) || isOnBreak(student)) continue; // someone who left, or is on a break, isn't nagged about payment
    if (student.telegramAccessStatus !== 'active') continue;
    if (!ISO_DATE.test(student.dueDate || '') || student.dueDate >= today) continue;
    students.update(student.id, { telegramAccessStatus: 'overdue' });
    if (!student.telegramChatId) continue;
    const revokeDate = addDays(student.dueDate, GRACE_DAYS);
    const ok = await sendMessageWithAppButton(
      student.telegramChatId,
      `⚠️ Payment was due on ${student.dueDate}. You'll lose group access on ${revokeDate} unless you pay.`,
      'Pay in the app',
    );
    if (!ok) logAccess({ studentId: student.id, action: 'notify_failed', reason: 'overdue_warning' });
  }

  // Step 2: active|overdue -> revoked, removed from every group they're
  // enrolled in once past grace.
  for (const student of students.list()) {
    if (offGroups.has(student.groupId) || isOnBreak(student)) continue;
    if (!['active', 'overdue'].includes(student.telegramAccessStatus)) continue;
    if (!ISO_DATE.test(student.dueDate || '') || isWithinGrace(student)) continue;

    const group = groups.get(student.groupId);
    if (group?.tgChatId && student.telegramChatId) {
      try {
        await kickMember(group.tgChatId, student.telegramChatId);
        logAccess({ studentId: student.id, groupId: group.id, action: 'removed' });
      } catch (err) {
        const migrated = await handleGroupCallFailure(err, group, () => kickMember(group.tgChatId, student.telegramChatId));
        if (migrated) {
          logAccess({ studentId: student.id, groupId: group.id, action: 'removed' });
        } else {
          // Couldn't actually remove them (bot lost admin rights, etc.) —
          // leave the status alone so the next run retries, rather than
          // marking them revoked when they're still sitting in the group.
          logAccess({ studentId: student.id, groupId: group.id, action: 'notify_failed', reason: err.message });
          continue;
        }
      }
    }
    students.update(student.id, { telegramAccessStatus: 'revoked' });
    if (student.telegramChatId) {
      const ok = await sendMessageWithAppButton(student.telegramChatId, '🚫 Group access removed. Pay in the app to return.', 'Pay in the app');
      if (!ok) logAccess({ studentId: student.id, action: 'notify_failed', reason: 'revoked_message' });
    }
  }
}

// Flow 4 — called from the students PATCH route right after a payment
// edit is saved. previousStatus is the student's telegramAccessStatus
// *before* this payment update; only overdue/revoked students get the
// rejoin nudge — a still-active student paying early has nothing to
// rejoin.
//
// A student who has never gone through Flow 1 has no telegramAccessStatus
// at all (unlinked) — most students paying most invoices fall in this
// bucket, and none of this concerns them: skip entirely rather than
// stamping a Telegram-tracking field onto a student who's never touched
// Telegram group access.
export async function reactivateIfPaid(student, previousStatus) {
  if (!previousStatus) return;
  if (!isCoveredToday(student)) return;
  if (student.telegramAccessStatus === 'active') return;
  students.update(student.id, { telegramAccessStatus: 'active' });
  logAccess({ studentId: student.id, action: 'reactivated' });

  if (!student.telegramChatId || !['overdue', 'revoked'].includes(previousStatus)) return;
  const group = groups.get(student.groupId);
  if (!group?.tgInviteLink) return;
  const ok = await sendMessageWithUrlButton(student.telegramChatId, '✅ Payment received. Tap to rejoin your group.', 'Rejoin group', group.tgInviteLink);
  if (!ok) logAccess({ studentId: student.id, groupId: group.id, action: 'notify_failed', reason: 'reactivation_message' });
}

export const _internal = { isCoveredToday, isWithinGrace, todayIso, addDays, GRACE_DAYS };
