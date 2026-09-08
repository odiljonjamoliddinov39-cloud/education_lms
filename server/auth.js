import jwt from 'jsonwebtoken';
import { hasPermission, isUnscopedRole } from './roles.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me';
const TOKEN_TTL = '12h';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

// Parent/student sessions aren't backed by the staff users collection —
// the token's subject is the parent account id or student record id
// directly, since login is email+password rather than a Telegram
// identity lookup.
export function signPortalToken({ id, role }) {
  return jwt.sign({ sub: id, role }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or invalid authorization header' });
  }
  try {
    req.auth = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}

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
export function requirePermission(section) {
  return (req, res, next) => {
    if (!req.auth || !hasPermission(req.auth.role, section)) {
      return res.status(403).json({ error: 'You do not have permission to do that' });
    }
    next();
  };
}

// For routes that are inherently admin-only (notifications) rather than
// gated by a configurable section — "unscoped" is this app's own term
// for full, cross-group access (Administrator, by default).
export function requireUnscoped(req, res, next) {
  if (!req.auth || !isUnscopedRole(req.auth.role)) {
    return res.status(403).json({ error: 'You do not have permission to do that' });
  }
  next();
}
