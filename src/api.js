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
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

// A network-level failure here (dropped wifi, DNS hiccup, a proxy briefly
// resetting the connection) throws before a response ever comes back —
// distinct from the server actively rejecting the file (bad type, too
// large), which still returns a normal response. Retried once after a
// beat, since those blips are usually transient; only reported as a
// connection problem if the retry fails too, so the message stays
// specific instead of a generic "upload failed" either way.
export async function uploadFile(path, file, _retrying = false) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const form = new FormData();
  form.append('file', file);

  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method: 'POST', headers, body: form });
  } catch (err) {
    if (!_retrying) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return uploadFile(path, file, true);
    }
    throw new ApiError('Could not reach the server — check your internet connection and try again.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data;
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
