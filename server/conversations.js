import { createCollection } from './collection.js';
import { getParentAccount, studentsForParent } from './parentAccounts.js';
import { students } from './entities.js';
import { createNotification } from './notifications.js';

const conversations = createCollection('conversations');
const messages = createCollection('messages');

// Who's-typing state is ephemeral by nature — it's stale the instant the
// person stops typing — so it lives in memory rather than a JSON file.
// Resets on server restart, which is fine: nobody's mid-keystroke then.
const typing = new Map();
const TYPING_TTL_MS = 4000;

export function setTyping(conversationId, side) {
  typing.set(`${conversationId}:${side}`, Date.now());
}
export function isTyping(conversationId, side) {
  const at = typing.get(`${conversationId}:${side}`);
  return Boolean(at) && Date.now() - at < TYPING_TTL_MS;
}

// One conversation per parent/student account — the academy's staff is a
// single collective inbox on the other end, not a per-staff-member thread.
export function findOrCreateConversation(partyType, partyId) {
  const existing = conversations.list().find((c) => c.partyType === partyType && c.partyId === partyId);
  if (existing) return existing;
  return conversations.create({
    partyType,
    partyId,
    staffLastReadAt: null,
    partyLastReadAt: null,
    lastMessageAt: null,
    lastMessagePreview: '',
  });
}

export function getConversation(id) {
  return conversations.get(id);
}

// The label staff see for a conversation is the party's own login
// (email) — same account they sign in to the Mini App with — plus a
// human name for context.
function partyInfo(conversation) {
  if (conversation.partyType === 'parent') {
    const account = getParentAccount(conversation.partyId);
    if (!account) return { email: null, name: 'Deleted parent account' };
    const kids = studentsForParent(account.id);
    const name = kids.length ? `Parent of ${kids.map((s) => s.name).join(', ')}` : 'Parent';
    return { email: account.email, name };
  }
  const student = students.get(conversation.partyId);
  if (!student) return { email: null, name: 'Deleted student account' };
  return { email: student.studentEmail || null, name: student.name };
}

function unreadCount(conversation, viewerSenderType, viewerLastReadAt) {
  if (!conversation.lastMessageAt) return 0;
  return messages
    .list()
    .filter((m) => m.conversationId === conversation.id && m.senderType === viewerSenderType && (!viewerLastReadAt || m.createdAt > viewerLastReadAt))
    .length;
}
const unreadForStaff = (c) => unreadCount(c, 'party', c.staffLastReadAt);
const unreadForParty = (c) => unreadCount(c, 'staff', c.partyLastReadAt);

export function listConversationsForStaff() {
  return conversations
    .list()
    .map((c) => {
      const info = partyInfo(c);
      return {
        id: c.id,
        partyType: c.partyType,
        partyId: c.partyId,
        email: info.email,
        name: info.name,
        lastMessageAt: c.lastMessageAt,
        lastMessagePreview: c.lastMessagePreview,
        unread: unreadForStaff(c),
      };
    })
    .sort((a, b) => (b.lastMessageAt || '').localeCompare(a.lastMessageAt || ''));
}

export function conversationSummaryForParty(conversation) {
  return { id: conversation.id, unread: unreadForParty(conversation) };
}

export function listMessages(conversationId) {
  return messages
    .list()
    .filter((m) => m.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function previewFor(kind, text) {
  if (kind === 'text') return text.length > 80 ? `${text.slice(0, 80)}…` : text;
  if (kind === 'voice') return 'Voice message';
  return 'File';
}

export function addMessage(conversationId, { senderType, senderId, senderName, kind, text, file }) {
  const now = new Date().toISOString();
  const message = messages.create({
    conversationId,
    senderType,
    senderId,
    senderName,
    kind,
    text: text || null,
    file: file || null,
    createdAt: now,
  });
  const patch = { lastMessageAt: now, lastMessagePreview: previewFor(kind, text || '') };
  // Sending a message also counts as having read up to that point on the
  // sender's own side — they clearly just saw the thread.
  if (senderType === 'staff') patch.staffLastReadAt = now;
  else patch.partyLastReadAt = now;
  conversations.update(conversationId, patch);

  // A parent/student writing in is the one chat event admins actually
  // need pinged about — staff replies don't need to notify staff.
  if (senderType === 'party') {
    createNotification({
      type: 'message',
      meta: { conversationId, partyName: senderName, preview: previewFor(kind, text || '') },
    });
  }

  return message;
}

export function markRead(conversationId, side) {
  const now = new Date().toISOString();
  conversations.update(conversationId, side === 'staff' ? { staffLastReadAt: now } : { partyLastReadAt: now });
}

export function getMessageFile(conversationId, messageId) {
  const message = messages.list().find((m) => m.id === messageId && m.conversationId === conversationId);
  return message?.file || null;
}
