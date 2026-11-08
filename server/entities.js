import { createCollection } from './collection.js';

export const groups = createCollection('groups');
export const students = createCollection('students');
export const lessons = createCollection('lessons');
export const topics = createCollection('topics');
export const homework = createCollection('homework');
// Every join/decline/removal/reactivation decision the Telegram
// group-access job and bot handler make — see telegram/accessControl.js.
export const tgAccessLog = createCollection('tg_access_log');

// A student who left (or a trial student who didn't join) is archived, not
// deleted: hidden from rosters and sweeps, kept with their money history.
export const isArchived = (s) => s?.status === 'archived';
