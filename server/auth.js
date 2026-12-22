import jwt from 'jsonwebtoken';
import { hasPermission } from './roles.js';
import { findById } from './store.js';
import { students } from './entities.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me';
const TOKEN_TTL = '12h';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

// Student portal sessions aren't backed by the staff users collection —
// the token's subject is the student record id directly, since login is
// email+password rather than a Telegram identity lookup.
export function signPortalToken({ id, role }) {
  return jwt.sign({ sub: id, role }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or invalid authorization header' });
  }
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
  // The token only proves who signed in. The account is looked up again on every request, so a deactivated or deleted account
  // loses access at once and a changed role takes effect at once (a token used to stay valid, with its old role, for 12 hours).
  if (payload.role === 'student') {
    // (a deleted student's token stops working; students who signed up through Telegram have no email, so only existence is checked)
    if (!students.get(payload.sub)) return res.status(401).json({ error: 'Session no longer valid' });
  } else {
    const user = findById(payload.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'Session no longer valid' });
    payload = { ...payload, role: user.role };
  }
  req.auth = payload;
  next();
}

// Students (the Mini App) only ever use /api/telegram/*, /api/auth/* and the health check. Everything else is staff data
// (people, homework of every group, events, sales, finance...), so a student's token is turned away there, whatever the
// route's own checks say.
const STUDENT_PATHS = [/^\/telegram(\/|$)/, /^\/auth(\/|$)/, /^\/health$/];
export function keepStudentsInTheirArea(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return next();
  let payload;
  try { payload = jwt.verify(token, JWT_SECRET); } catch { return next(); }
  if (payload.role === 'student' && !STUDENT_PATHS.some((re) => re.test(req.path))) {
    return res.status(403).json({ error: 'You do not have permission to do that' });
  }
  next();
}

// Too many wrong passwords for one account: the next attempts are refused for a while (a correct password does not
// get around it, or guessing would only be slowed down, not stopped). The counter is kept per account, in memory.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const failures = new Map(); // email -> { count, first }
const loginKey = (email) => String(email || '').trim().toLowerCase();
export function loginLocked(email) {
  const f = failures.get(loginKey(email));
  if (!f) return 0;
  if (Date.now() - f.first > LOGIN_WINDOW_MS) { failures.delete(loginKey(email)); return 0; }
  return f.count >= LOGIN_MAX_FAILURES ? Math.ceil((f.first + LOGIN_WINDOW_MS - Date.now()) / 1000) : 0;
}
export function loginFailed(email) {
  const key = loginKey(email);
  const f = failures.get(key);
  if (!f || Date.now() - f.first > LOGIN_WINDOW_MS) failures.set(key, { count: 1, first: Date.now() });
  else f.count += 1;
  if (failures.size > 5000) for (const [k, v] of failures) if (Date.now() - v.first > LOGIN_WINDOW_MS) failures.delete(k);
}
export const loginSucceeded = (email) => failures.delete(loginKey(email));

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return res.status(403).json({ error: 'You do not have permission to do that' });
    }
    next();
  };
}

// For staff routes: checks the signed-in user's role against the roles
// collection's per-section permission flags, rather than a fixed list of
// role names — this is what makes roles configurable from the Team page.
// 403 unless the role has at least one of the sections.
export function requireAnyPermission(...sections) {
  return (req, res, next) => {
    if (!req.auth || !sections.some((section) => hasPermission(req.auth.role, section))) {
      return res.status(403).json({ error: 'You do not have permission to do that' });
    }
    next();
  };
}

export function requirePermission(section) {
  return (req, res, next) => {
    if (!req.auth || !hasPermission(req.auth.role, section)) {
      return res.status(403).json({ error: 'You do not have permission to do that' });
    }
    next();
  };
}
