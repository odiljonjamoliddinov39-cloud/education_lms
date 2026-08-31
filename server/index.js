import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import bcrypt from 'bcryptjs';
import { requireAuth, requireRole, signToken } from './auth.js';
import { ROLES, countAdmins, createUser, deleteUser, findByEmail, findById, listUsers, updateUser } from './store.js';

const PORT = process.env.PORT || 4000;
const app = express();
app.use(cors());
app.use(express.json());

function publicUser(u) {
  const { passwordHash, ...rest } = u;
  return rest;
}

// ---------- Seed a default administrator on first boot ----------
const DEFAULT_ADMIN = { name: 'Dr. Aris Thorne', email: 'admin@launchdeck.local', password: 'admin123' };
if (listUsers().length === 0) {
  const passwordHash = bcrypt.hashSync(DEFAULT_ADMIN.password, 10);
  createUser({ name: DEFAULT_ADMIN.name, email: DEFAULT_ADMIN.email, passwordHash, role: 'administrator' });
  console.log('No accounts found — seeded a default administrator:');
  console.log(`  email:    ${DEFAULT_ADMIN.email}`);
  console.log(`  password: ${DEFAULT_ADMIN.password}`);
  console.log('  (sign in, then create real accounts and change this one)');
}

// ---------- Auth ----------
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  const user = findByEmail(email);
  if (!user || !user.active || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  const token = signToken(user);
  res.json({ token, user: publicUser(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = findById(req.auth.sub);
  if (!user || !user.active) return res.status(401).json({ error: 'Session no longer valid' });
  res.json({ user: publicUser(user) });
});

// ---------- Account management (administrator only) ----------
app.get('/api/users', requireAuth, requireRole('administrator'), (req, res) => {
  res.json({ users: listUsers().map(publicUser) });
});

app.post('/api/users', requireAuth, requireRole('administrator'), (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Name, email, password, and role are all required' });
  }
  if (!ROLES.includes(role)) return res.status(400).json({ error: `Role must be one of: ${ROLES.join(', ')}` });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (findByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });

  const passwordHash = bcrypt.hashSync(password, 10);
  const user = createUser({ name, email, passwordHash, role });
  res.status(201).json({ user: publicUser(user) });
});

app.patch('/api/users/:id', requireAuth, requireRole('administrator'), (req, res) => {
  const target = findById(req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });

  const { name, role, active, password } = req.body || {};
  const patch = {};
  if (name !== undefined) patch.name = name;
  if (role !== undefined) {
    if (!ROLES.includes(role)) return res.status(400).json({ error: `Role must be one of: ${ROLES.join(', ')}` });
    patch.role = role;
  }
  if (active !== undefined) patch.active = Boolean(active);
  if (password) {
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    patch.passwordHash = bcrypt.hashSync(password, 10);
  }

  const demotesOrDeactivatesLastAdmin =
    target.role === 'administrator' &&
    ((patch.role && patch.role !== 'administrator') || patch.active === false) &&
    countAdmins() <= 1;
  if (demotesOrDeactivatesLastAdmin) {
    return res.status(400).json({ error: 'Cannot remove the last remaining administrator' });
  }

  const updated = updateUser(req.params.id, patch);
  res.json({ user: publicUser(updated) });
});

app.delete('/api/users/:id', requireAuth, requireRole('administrator'), (req, res) => {
  const target = findById(req.params.id);
  if (!target) return res.status(404).json({ error: 'Account not found' });
  if (target.id === req.auth.sub) return res.status(400).json({ error: 'You cannot delete your own account' });
  if (target.role === 'administrator' && countAdmins() <= 1) {
    return res.status(400).json({ error: 'Cannot remove the last remaining administrator' });
  }
  deleteUser(req.params.id);
  res.status(204).end();
});

app.listen(PORT, () => {
  console.log(`Launch Deck API listening on http://localhost:${PORT}`);
});
