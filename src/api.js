import { notifyDataChanged } from './lib/dataSync.js';

const TOKEN_KEY = 'launchdeck.token';

// In local dev the Vite proxy forwards /api to the backend, so a relative
// path works. Deployed separately (dashboard on Vercel, API on Render),
// VITE_API_URL points at the backend's own origin instead — set at build
// time in the hosting provider's project settings.
const API_BASE = import.meta.env.VITE_API_URL || '';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    // The server's full error payload (e.g. a list of conflicts), if any.
    this.body = body;
  }
}

// Writes to these do not change anything the lists show (sign-in, bell, chat typing/messages
// that the chat page polls itself), so they must not make every list refetch.
const QUIET_WRITES = /^\/(auth|notifications|conversations)(\/|\?|$)/;

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers,
    // Always ask the server: never show an answer the browser kept from earlier.
    cache: 'no-store',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // A successful write means other lists on screen may now be out of date.
  const changed = () => { if (method !== 'GET' && !QUIET_WRITES.test(path)) notifyDataChanged(); };
  if (res.status === 204) { if (res.ok) changed(); return null; }
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data);
  }
  changed();
  return data;
}

// fetch() has no way to notice a connection that goes silent mid-upload —
// no bytes, no error, the promise just never settles, which is what left
// an upload stuck on "Uploading…" forever with no way out. XMLHttpRequest
// is the only browser API that reports upload progress, which doubles as
// a stall detector: no progress event for UPLOAD_STALL_MS means the
// connection is presumed dead and the request is aborted instead of left
// hanging. xhr.timeout is a hard backstop for the rarer case where the
// upload finishes sending but the server's response itself never arrives.
const UPLOAD_STALL_MS = 20000;
const UPLOAD_HARD_TIMEOUT_MS = 10 * 60 * 1000;
const UPLOAD_RETRY_DELAYS_MS = [1500, 3000];

function uploadOnce(path, file, onProgress) {
  return new Promise((resolve, reject) => {
    const token = getToken();
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/api${path}`);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.timeout = UPLOAD_HARD_TIMEOUT_MS;

    let lastProgressAt = Date.now();
    const stallTimer = setInterval(() => {
      if (Date.now() - lastProgressAt > UPLOAD_STALL_MS) {
        clearInterval(stallTimer);
        xhr.abort();
      }
    }, 2000);
    const stop = () => clearInterval(stallTimer);

    xhr.upload.onprogress = (e) => {
      lastProgressAt = Date.now();
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      stop();
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* non-JSON error page */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(data.error || `Request failed (${xhr.status})`, xhr.status));
    };
    xhr.onerror = () => { stop(); reject(new Error('UPLOAD_NETWORK_ERROR')); };
    xhr.ontimeout = () => { stop(); reject(new Error('UPLOAD_STALLED')); };
    xhr.onabort = () => { stop(); reject(new Error('UPLOAD_STALLED')); };

    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

// A network-level failure (dropped wifi, DNS hiccup, a proxy briefly
// resetting the connection) fails fast and is worth a couple of quick
// retries — those blips are usually transient. A stall (the connection
// going silent mid-upload with no error at all) is different and isn't
// retried automatically: silently resending a large file over and over
// on a dead connection just multiplies the wait, so it's surfaced right
// away with a message the user can act on by retrying once their signal
// is back.
export async function uploadFile(path, file, { onProgress, _attempt = 0 } = {}) {
  try {
    const result = await uploadOnce(path, file, onProgress);
    if (!QUIET_WRITES.test(path)) notifyDataChanged();
    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err.message === 'UPLOAD_NETWORK_ERROR' && _attempt < UPLOAD_RETRY_DELAYS_MS.length) {
      await new Promise((resolve) => setTimeout(resolve, UPLOAD_RETRY_DELAYS_MS[_attempt]));
      return uploadFile(path, file, { onProgress, _attempt: _attempt + 1 });
    }
    if (err.message === 'UPLOAD_NETWORK_ERROR') {
      throw new ApiError('Could not reach the server — check your internet connection and try again.', 0);
    }
    if (err.message === 'UPLOAD_STALLED') {
      throw new ApiError('Upload stalled — your connection dropped mid-transfer. Try again when your signal is better.', 0);
    }
    throw err;
  }
}

// Same reasoning as downloadFile below, but for content played inline
// (voice messages) rather than saved — returns an object URL instead of
// triggering a save-as. Caller is responsible for URL.revokeObjectURL
// once done with it.
export async function fetchBlobUrl(path) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api${path}`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

// For content a client-side library needs to parse itself (mammoth for
// .docx) rather than just display — raw bytes, not a blob: URL.
export async function fetchArrayBuffer(path) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api${path}`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return res.arrayBuffer();
}

// Plain <a href> can't carry the Authorization header, so downloads are
// fetched as a blob and handed to the browser as a synthetic click —
// keeps the JWT out of the URL (history, referrer, server logs) too.
export async function downloadFile(path, filename) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api${path}`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
