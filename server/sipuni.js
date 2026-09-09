import crypto from 'node:crypto';

// Sipuni's click-to-call ("callback") API: given a staff member's own SIP
// extension (their MicroSIP softphone) and an external number, Sipuni rings
// the extension first — once the staff member picks up, it dials the
// external number and bridges the two legs. Credentials come from the
// Sipuni cabinet (Settings -> Integrations -> API): a "user" id for the PBX
// account and a secret key used only to sign each request, never sent
// directly.
const SIPUNI_USER = process.env.SIPUNI_USER || '';
const SIPUNI_SECRET = process.env.SIPUNI_SECRET || '';
const SIPUNI_CALLBACK_URL = 'https://sipuni.com/api/callback/call_number';

export function isSipuniConfigured() {
  return Boolean(SIPUNI_USER && SIPUNI_SECRET);
}

function signRequest({ antiaon, phone, reverse, sipExtension }) {
  const raw = [antiaon, phone, reverse, sipExtension, SIPUNI_USER, SIPUNI_SECRET].join('+');
  return crypto.createHash('md5').update(raw).digest('hex');
}

// reverse=0 keeps the default order: ring the staff member's extension
// first, then the external number, once they answer.
export async function requestCallback({ phone, sipExtension, antiaon = 0, reverse = 0 }) {
  const hash = signRequest({ antiaon, phone, reverse, sipExtension });
  const body = new URLSearchParams({
    antiaon: String(antiaon),
    phone,
    reverse: String(reverse),
    sipnumber: sipExtension,
    user: SIPUNI_USER,
    hash,
  });
  const res = await fetch(SIPUNI_CALLBACK_URL, { method: 'POST', body });
  const text = await res.text();
  if (!res.ok) throw new Error(`Sipuni responded with ${res.status}: ${text.slice(0, 200)}`);
  return text;
}
