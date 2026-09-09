import { getSetting, setSetting, clearSetting } from './settings.js';

// Utel (utel.uz) click-to-call, via their REST API — NOT Sipuni. Each
// customer gets their own subdomain (e.g. utc140.utel.uz) and API base
// (https://api.utc140.utel.uz/api/v1). Auth is a Bearer token from
// POST /auth/login (email + password); the token doesn't expire on its
// own, only on logout or a password change. We log in once when the
// admin connects and store only the resulting token — never the password.
//
// Call origination (POST /integration/services/originate) rings the
// staff member's own extension first (their MicroSIP line), then bridges
// to the external number once they pick up — same two-leg model as any
// PBX click-to-call. Confirmed against a live account: the fields are
// ps_user (matches the /ats/ps-user module Utel registers extensions
// under) and exten (matches the exten field their AmoCRM widget uses) —
// their 422 response for a first guess (sip_user_id/call_to) named both
// fields as missing, which is what pinned down the real names.

function apiBase(domain) {
  return `https://api.${domain}/api/v1`;
}

function getConnection() {
  return getSetting('utel') || null;
}

export function isUtelConfigured() {
  const conn = getConnection();
  return Boolean(conn?.domain && conn?.accessToken);
}

// Never returns the access token — only enough to show connection status.
export function getUtelStatus() {
  const conn = getConnection();
  if (!conn?.domain || !conn?.accessToken) return { configured: false, domain: null, email: null };
  return { configured: true, domain: conn.domain, email: conn.email || null };
}

// Logs in against Utel's own API to obtain a token, then stores the
// token (not the password). Throws with a user-facing message on
// failure — bad domain, bad credentials, or Utel unreachable.
export async function connectUtel({ domain, email, password }) {
  const cleanDomain = domain.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  let res;
  try {
    res = await fetch(`${apiBase(cleanDomain)}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new Error(`Could not reach ${cleanDomain} — check the domain`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.result?.access_token) {
    throw new Error(data?.message || 'Login failed — check the domain, email, and password');
  }
  setSetting('utel', { domain: cleanDomain, email, accessToken: data.result.access_token });
}

export async function disconnectUtel() {
  const conn = getConnection();
  if (conn?.domain && conn?.accessToken) {
    // Best-effort — invalidate the token on Utel's side too, but don't
    // block disconnecting locally if Utel is unreachable.
    try {
      await fetch(`${apiBase(conn.domain)}/auth/logout`, {
        method: 'POST',
        headers: { Accept: 'application/json', Authorization: `Bearer ${conn.accessToken}` },
      });
    } catch {
      // Ignore — we're clearing our own record regardless.
    }
  }
  clearSetting('utel');
}

export async function requestCallback({ phone, sipExtension }) {
  const conn = getConnection();
  if (!conn?.domain || !conn?.accessToken) throw new Error('Utel is not connected');

  const res = await fetch(`${apiBase(conn.domain)}/integration/services/originate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${conn.accessToken}`,
    },
    body: JSON.stringify({ ps_user: sipExtension, exten: phone }),
  });
  const data = await res.json().catch(() => ({}));

  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) {
    const detail = data?.errors ? Object.values(data.errors).flat().join(' ') : data?.message;
    throw new Error(detail || `Utel responded with ${res.status}`);
  }
  return data;
}
