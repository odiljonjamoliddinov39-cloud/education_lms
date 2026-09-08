import { randomUUID } from 'node:crypto';
import { createCollection } from './collection.js';
import { createNotification } from './notifications.js';

const events = createCollection('events');

// Every staff account can read and comment on events (that's the whole
// point — "notification goes to all users"). Only accounts with the
// 'events' permission can create one, and only its creator or an
// administrator can later resolve it as done/cancelled — see the
// canResolve check at the route level in index.js.
export function createEvent({ title, description, when, createdBy, createdByName }) {
  const row = events.create({
    title,
    description: description || '',
    when: when || '',
    status: 'scheduled',
    createdBy,
    createdByName,
    resolvedBy: null,
    resolvedByName: null,
    resolvedAt: null,
    comments: [],
  });
  createNotification({
    type: 'event_created',
    meta: { eventId: row.id, title: row.title, createdByName },
    actorId: createdBy,
    audience: 'all',
  });
  return row;
}

export function listEvents() {
  return events.list().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getEvent(id) {
  return events.get(id);
}

export function addEventComment(id, { userId, userName, text }) {
  const event = events.get(id);
  if (!event) return null;
  const comment = { id: randomUUID(), userId, userName, text, createdAt: new Date().toISOString() };
  return events.update(id, { comments: [...(event.comments || []), comment] });
}

export function setEventStatus(id, status, resolvedBy, resolvedByName) {
  return events.update(id, { status, resolvedBy, resolvedByName, resolvedAt: new Date().toISOString() });
}
