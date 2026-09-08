import { createCollection } from './collection.js';
import { findById } from './store.js';
import { isUnscopedRole } from './roles.js';

const notifications = createCollection('notifications');

// Notifications go to every account with full, unscoped access — "admin
// or administrator" in the app's own terms — not a configurable
// permission section, since this is inherently an admin-only feed.
// readBy tracks who's seen it individually rather than one shared
// cursor, since more than one admin account can exist.
const MAX_STORED = 300;

function pruneIfNeeded() {
  const all = notifications._readAll();
  if (all.length > MAX_STORED) {
    const sorted = [...all].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    notifications._writeAll(sorted.slice(sorted.length - MAX_STORED));
  }
}

// actorId, when given, is whoever triggered the event — if they're
// themselves an admin, the notification is pre-marked read for them
// alone, since they obviously already know about their own action.
export function createNotification({ type, meta = {}, actorId = null }) {
  const readBy = [];
  if (actorId) {
    const actor = findById(actorId);
    if (actor && isUnscopedRole(actor.role)) readBy.push(actorId);
  }
  const row = notifications.create({ type, meta, readBy });
  pruneIfNeeded();
  return row;
}

export function listNotificationsFor(userId) {
  const all = notifications.list();
  const items = [...all]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50)
    .map((n) => ({ id: n.id, type: n.type, meta: n.meta, createdAt: n.createdAt, read: n.readBy.includes(userId) }));
  const unread = all.filter((n) => !n.readBy.includes(userId)).length;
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
