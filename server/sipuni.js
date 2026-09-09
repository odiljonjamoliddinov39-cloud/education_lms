import crypto from 'node:crypto';
import { getSetting, setSetting, clearSetting } from './settings.js';

// Sipuni's click-to-call ("callback") API: given a staff member's own SIP
// extension (their MicroSIP softphone) and an external number, Sipuni rings
// the extension first — once the staff member picks up, it dials the
// external number and bridges the two legs. Credentials are a "user" id for
// the PBX account and a secret key used only to sign each request, never
// sent directly — issued in the Sipuni cabinet (Settings -> Integrations ->
// API).
//
// Stored in the settings collection so an administrator can connect Sipuni
// from the Team & Roles screen instead of editing server env vars. Env vars
// still work as a fallback, for anyone who set them up before this screen
// existed.
const SIPUNI_CALLBACK_URL = 'https://sipuni.com/api/callback/call_number';

function getCredentials() {
  const stored = getSetting('sipuni') || {};
  return {
    user: stored.user || process.env.SIPUNI_USER || '',
    secret: stored.secret || process.env.SIPUNI_SECRET || '',
  };
}

export function isSipuniConfigured() {
  const { user, secret } = getCredentials();
  return Boolean(user && secret);
}

// Never returns the secret — this is what the settings screen reads back
// to show connection status without re-exposing the key.
export function getSipuniStatus() {
  const { user, secret } = getCredentials();
  return { configured: Boolean(user && secret), user: user || null };
}

export function saveSipuniCredentials({ user, secret }) {
  setSetting('sipuni', { user, secret });
}

export function disconnectSipuni() {
  clearSetting('sipuni');
}

function signRequest({ antiaon, phone, reverse, sipExtension, user, secret }) {
  const raw = [antiaon, phone, reverse, sipExtension, user, secret].join('+');
  return crypto.createHash('md5').update(raw).digest('hex');
}

// reverse=0 keeps the default order: ring the staff member's extension
// first, then the external number, once they answer.
export async function requestCallback({ phone, sipExtension, antiaon = 0, reverse = 0 }) {
  const { user, secret } = getCredentials();
  const hash = signRequest({ antiaon, phone, reverse, sipExtension, user, secret });
  const body = new URLSearchParams({
    antiaon: String(antiaon),
    phone,
    reverse: String(reverse),
    sipnumber: sipExtension,
    user,
    hash,
  });
  const res = await fetch(SIPUNI_CALLBACK_URL, { method: 'POST', body });
  const text = await res.text();
  if (!res.ok) throw new Error(`Sipuni responded with ${res.status}: ${text.slice(0, 200)}`);
  return text;
}
