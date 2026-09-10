import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './collection.js';
import { getSetting, setSetting } from './settings.js';
import { fetchGroups, fetchMemberships, fetchStudents, fetchPayments, fetchStaff } from './lmsApi.js';

// A local mirror of the external online-groups data, kept fresh with the
// API's own ?updated_after= incremental sync (see the docs' section 5) —
// each resource fetches only what changed since its own last sync and
// upserts it into a small JSON file, keyed by the *remote* id rather than
// createCollection()'s usual randomUUID (a re-sync must overwrite the same
// row, not duplicate it). There's no background timer — a request for any
// online/* route triggers a cheap incremental catch-up first, which keeps
// this consistent with how the rest of the app has no in-process
// schedulers outside the Telegram bot's own long-polling.

const RESOURCES = {
  groups: { file: 'online_groups.json', fetch: fetchGroups },
  memberships: { file: 'online_memberships.json', fetch: fetchMemberships },
  students: { file: 'online_students.json', fetch: fetchStudents },
  payments: { file: 'online_payments.json', fetch: fetchPayments },
  staff: { file: 'online_staff.json', fetch: fetchStaff },
};

function fileFor(name) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, RESOURCES[name].file);
  if (!existsSync(file)) writeFileSync(file, '[]', 'utf8');
  return file;
}

function readCache(name) {
  try {
    return JSON.parse(readFileSync(fileFor(name), 'utf8'));
  } catch {
    return [];
  }
}

function writeCache(name, rows) {
  writeFileSync(fileFor(name), JSON.stringify(rows), 'utf8');
}

function syncState() {
  return getSetting('lmsSyncState') || {};
}

// Fetches only rows changed since this resource's last sync (or
// everything, with force:true — used for the first sync right after
// connecting, and for a manual "sync now"), then upserts them into the
// local cache by id. Captures the cutoff *before* fetching so a record
// that changes mid-fetch is simply picked up again next time rather than
// missed.
export async function syncResource(name, { force = false } = {}) {
  const state = syncState();
  const cutoff = force ? undefined : state[name];
  const startedAt = new Date().toISOString();

  const fresh = await RESOURCES[name].fetch(cutoff ? { updated_after: cutoff } : undefined);

  if (fresh.length) {
    const cache = force ? [] : readCache(name);
    const byId = new Map(cache.map((row) => [row.id, row]));
    for (const row of fresh) byId.set(row.id, row);
    writeCache(name, Array.from(byId.values()));
  } else if (force) {
    writeCache(name, []);
  }

  setSetting('lmsSyncState', { ...syncState(), [name]: startedAt });
  return readCache(name);
}

export function cached(name) {
  return readCache(name);
}

export async function syncAll({ force = false } = {}) {
  const result = {};
  for (const name of Object.keys(RESOURCES)) {
    result[name] = await syncResource(name, { force });
  }
  return result;
}

export function clearCache() {
  for (const name of Object.keys(RESOURCES)) writeCache(name, []);
}
