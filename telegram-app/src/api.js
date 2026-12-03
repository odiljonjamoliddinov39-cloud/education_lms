const TOKEN_KEY = 'launchdeck.tg.token';

// In local dev the Vite proxy forwards /api to the backend, so a relative
// path works. Deployed separately (Mini App on Railway, API on Render),
// VITE_API_URL points at the backend's own origin instead — set at build
// time in the hosting provider's project settings.
const API_BASE = import.meta.env.VITE_API_URL || '';

// Some networks (certain countries/ISPs) can open this Mini App's own page
// but cannot reach the backend's address directly. When a direct call fails
// at the network level, every call from then on goes through the Mini App's
// own origin instead (api/[...path].js forwards it to the backend, which the
// student's phone can already reach). Remembered for the session so a blocked
// network pays the failed attempt once, not on every request.
const PROXY_KEY = 'launchdeck.tg.apiProxy';
let useProxy = false;
try { useProxy = sessionStorage.getItem(PROXY_KEY) === '1'; } catch { /* storage blocked */ }
const DIRECT_TIMEOUT_MS = 10000;

function switchToProxy() {
  useProxy = true;
  try { sessionStorage.setItem(PROXY_KEY, '1'); } catch { /* storage blocked */ }
}
function apiBase() {
  return useProxy ? '' : API_BASE;
}

function looksLikeBackendAnswer(res) {
  if (res.status === 204) return true;
  if (res.status === 451) return false;
  return (res.headers.get('content-type') || '').includes('json');
}

export class NetworkError extends Error {
  constructor() {
    super('Could not reach the server');
    this.network = true;
    this.status = 0;
  }
}

// fetch() against the API with the direct-then-proxy fallback. A reachable
// server that answers with an error status is NOT a network failure and is
// returned as-is. Reads give up on a silent direct connection after
// DIRECT_TIMEOUT_MS; writes only fall back on an outright connection failure,
// so a slow-but-delivered write is never sent a second time.
async function apiFetch(path, init = {}) {
  const isRead = !init.method || init.method === 'GET' || init.method === 'HEAD';
  // Reads are never served from a cache on the way (browser, ISP, CDN).
  const opts = isRead ? { ...init, cache: 'no-store' } : init;

  const viaProxy = async () => {
    try {
      return await fetch(`/api${path}`, opts);
    } catch {
      throw new NetworkError();
    }
  };
  if (!API_BASE) return viaProxy(); // same-origin deployment: nothing to fall back from

  const direct = async () => {
    const ctrl = isRead ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), DIRECT_TIMEOUT_MS) : null;
    try {
      return await fetch(`${API_BASE}/api${path}`, ctrl ? { ...opts, signal: ctrl.signal } : opts);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  if (useProxy) {
    // Already on the forwarder. If the forwarder itself is down or not set up
    // (502 from this origin), try the backend directly once, and go back
    // to direct calls if that works — a one-off blip must not leave the
    // session stuck on a broken route.
    let res = null;
    try { res = await fetch(`/api${path}`, opts); } catch { /* try direct below */ }
    if (res && res.status !== 502) return res;
    try {
      const back = await direct();
      useProxy = false;
      try { sessionStorage.removeItem(PROXY_KEY); } catch { /* storage blocked */ }
      return back;
    } catch {
      if (res) return res;
      throw new NetworkError();
    }
  }

  try {
    return await direct();
  } catch {
    switchToProxy();
    return viaProxy();
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code || null;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const init = {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
  let res = await apiFetch(path, init);

  // Some ISPs don't drop a blocked address — they answer for it with their own
  // page (or a 403/451). Every real API answer is JSON, so anything else on a
  // direct call means the request never reached the backend: go through this
  // origin instead. Safe to resend, because the backend never saw it.
  if (API_BASE && !useProxy && !looksLikeBackendAnswer(res)) {
    switchToProxy();
    res = await apiFetch(path, init);
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data.code);
  }
  return data;
}

export async function login(email, password) {
  return api('/telegram/login', { method: 'POST', body: { email, password } });
}

export async function whoami() {
  return api('/telegram/me');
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
    xhr.open('POST', `${apiBase()}/api${path}`);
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
    return await uploadOnce(path, file, onProgress);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err.message === 'UPLOAD_NETWORK_ERROR' && API_BASE && !useProxy) {
      // Can't reach the backend directly — retry once through this origin.
      switchToProxy();
      return uploadFile(path, file, { onProgress, _attempt });
    }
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

// Same idea as downloadFile, but for content played inline (voice
// messages) instead of saved — returns an object URL. Caller should
// URL.revokeObjectURL it once done.
export async function fetchBlobUrl(path) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await apiFetch(path, { headers });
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

  const res = await apiFetch(path, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return res.arrayBuffer();
}

// Plain <a href> can't carry the Authorization header, so downloads are
// fetched as a blob and handed to the browser as a synthetic click.
export async function downloadFile(path, filename) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await apiFetch(path, { headers });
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
