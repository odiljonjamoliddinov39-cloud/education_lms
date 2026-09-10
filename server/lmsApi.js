import { getSetting, setSetting, clearSetting } from './settings.js';

// Read-only client for the separate "online groups" LMS system
// (payment.toshqondiy.uz/api/lms/) — a different Postgres-backed app run
// by the same client for their online (non-in-person) course offering.
// The whole API is GET-only at the gateway level (every other method is
// rejected with 405 before it reaches any view), so there is nothing here
// that can write back to it — this module only ever reads.
//
// Auth is a single long-lived Bearer key (no login handshake, unlike
// Utel) — the docs are explicit that this key must never reach a
// browser, since it grants read access to the whole student/payment
// database. It is stored the same way the Utel token is: server-side
// only, via settings.js.

const API_BASE = 'https://payment.toshqondiy.uz/api/lms';

function getConnection() {
  return getSetting('lmsApi') || null;
}

export function isLmsApiConfigured() {
  return Boolean(getConnection()?.apiKey);
}

// Never returns the key itself — only enough to show connection status.
export function getLmsApiStatus() {
  const conn = getConnection();
  return { configured: Boolean(conn?.apiKey), connectedAt: conn?.connectedAt || null };
}

// Validates the key immediately against a lightweight endpoint so a
// pasted-in typo or an already-revoked key fails right away with a clear
// error, instead of silently saving something that will only break later
// when a sync runs.
export async function connectLmsApi({ apiKey }) {
  const key = (apiKey || '').trim();
  if (!key) throw new Error('API key is required');
  let res;
  try {
    res = await fetch(`${API_BASE}/summary/`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${key}` },
    });
  } catch {
    throw new Error('Could not reach the online-groups API — check your network and try again');
  }
  if (res.status === 401) throw new Error('Invalid API key');
  if (!res.ok) throw new Error(`Online-groups API responded with ${res.status}`);
  setSetting('lmsApi', { apiKey: key, connectedAt: new Date().toISOString() });
}

export function disconnectLmsApi() {
  clearSetting('lmsApi');
  clearSetting('lmsSyncState');
}

function buildUrl(path, params = {}) {
  const url = new URL(`${API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }
  return url.toString();
}

async function authedFetch(url) {
  const conn = getConnection();
  if (!conn?.apiKey) throw new Error('The online-groups API is not connected');
  const res = await fetch(url, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${conn.apiKey}` },
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 429) throw new Error('rate_limited');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail || `Online-groups API responded with ${res.status}`);
  return data;
}

async function authedGet(path, params) {
  return authedFetch(buildUrl(path, params));
}

// Follows `next` (already a full URL per the docs) until the list is
// exhausted, at page_size=500 (the API's documented max). A short delay
// between pages keeps well under the documented 120-requests/minute-per-IP
// limit even for the largest tables (~1800 students).
async function fetchAllPages(path, params) {
  let results = [];
  let url = buildUrl(path, { ...params, page_size: 500 });
  while (url) {
    const data = await authedFetch(url);
    results = results.concat(data.results || []);
    url = data.next || null;
    if (url) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return results;
}

export function fetchGroups(params) {
  return fetchAllPages('/groups/', params);
}
export function fetchMemberships(params) {
  return fetchAllPages('/memberships/', params);
}
export function fetchStudents(params) {
  return fetchAllPages('/students/', params);
}
export function fetchPayments(params) {
  return fetchAllPages('/payments/', params);
}
export function fetchStaff(params) {
  return fetchAllPages('/staff/', params);
}
export function fetchSummary() {
  return authedGet('/summary/');
}
export function fetchOperatorsKpi({ from, to } = {}) {
  return authedGet('/operators/kpi/', { from, to });
}
