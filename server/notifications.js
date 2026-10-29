import { createCollection } from './collection.js';

const notifications = createCollection('notifications');

// Two audiences: 'unscoped' (admin/administrator accounts only — logins
// created, overdue payments, chat messages) and 'all' (every staff
// account — event announcements). readBy tracks who's seen it
// individually rather than one shared cursor, since more than one
// account can be in either audience.
const MAX_STORED = 300;

function pruneIfNeeded() {
  const all = notifications._readAll();
  if (all.length > MAX_STORED) {
    const sorted = [...all].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    notifications._writeAll(sorted.slice(sorted.length - MAX_STORED));
  }
}

// actorId, when given, is whoever triggered the event — the notification
// is pre-marked read for them alone, since they obviously already know
// about their own action.
// audience 'users' targets specific accounts (userIds) — e.g. the teachers
// assigned to the group a student wrote in from.
export function createNotification({ type, meta = {}, actorId = null, audience = 'unscoped', userIds = [] }) {
  const readBy = actorId ? [actorId] : [];
  const row = notifications.create({ type, meta, audience, readBy, userIds });
  pruneIfNeeded();
  return row;
}

export function listNotificationsFor(userId, isUnscopedUser) {
  const visible = notifications.list().filter((n) => n.audience === 'all'
    || (n.audience === 'unscoped' && isUnscopedUser)
    || (n.audience === 'users' && (n.userIds || []).includes(userId)));
  const items = [...visible]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50)
    .map((n) => ({ id: n.id, type: n.type, meta: n.meta, createdAt: n.createdAt, read: n.readBy.includes(userId) }));
  const unread = visible.filter((n) => !n.readBy.includes(userId)).length;
  return { items, unread };
}

export function markNotificationRead(id, userId) {
  const n = notifications.get(id);
  if (!n) return null;
  if (n.readBy.includes(userId)) return n;
  return notifications.update(id, { readBy: [...n.readBy, userId] });
}

export function markAllNotificationsRead(userId) {
  for (const n of notifications.list()) {
    if (!n.readBy.includes(userId)) notifications.update(n.id, { readBy: [...n.readBy, userId] });
  }
}
