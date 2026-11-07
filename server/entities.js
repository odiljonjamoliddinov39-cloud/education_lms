import { createCollection } from './collection.js';

export const groups = createCollection('groups');
export const students = createCollection('students');
export const lessons = createCollection('lessons');
export const topics = createCollection('topics');
export const homework = createCollection('homework');
// Every join/decline/removal/reactivation decision the Telegram
// group-access job and bot handler make — see telegram/accessControl.js.
export const tgAccessLog = createCollection('tg_access_log');
