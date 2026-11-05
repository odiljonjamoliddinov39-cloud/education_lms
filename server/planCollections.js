import { registerMaterialRoutes } from './planMaterials.js';
import { createCollection } from './collection.js';
import { requireAuth } from './auth.js';
import { findById, listUsers } from './store.js';
import { hasPermission } from './roles.js';

export function registerPlanRoutes(app) {
  const plans = createCollection('planCollections');
  const topics = createCollection('planCollectionTopics');
  // Re-read the account and role on every request: stale tokens must not
  // retain access after account deactivation or a role change.
  function staff(req, res, next) {
    const user = findById(req.auth.sub);
    if (!user?.active) return res.status(403).json({ error: 'Akkaunt faol emas.' });
    req.planUser = user;
    next();
  }
  const manages = (u) => hasPermission(u.role, 'lessonplans');
  // Managers see every plan; everyone else only plans assigned to them.
  const visible = (p, u) => manages(u) || p.ownerId === u.id || (p.accessAccountIds || []).includes(u.id);
  function serialize(p, user) {
    const own = manages(user);
    return { id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt,
      ownerId: p.ownerId, ownerName: findById(p.ownerId)?.name || p.ownerName || '—', canManage: own, topicCount: topics.list().filter(t => t.planId === p.id).length,
      accessTeachers: own ? (p.accessAccountIds || []).map(id => findById(id)).filter(Boolean).map(u => ({ id: u.id, name: u.name })) : [] };
  }
  const auth = [requireAuth, staff];
  app.get('/api/plan-accounts', ...auth, (req, res) => {
    if (!manages(req.planUser)) return res.json({ items: [] });
    res.json({ items: listUsers().map(u => ({ id: u.id, name: u.name, role: u.role, active: Boolean(u.active) })) });
  });
  app.get('/api/plan-collections', ...auth, (req, res) => {
    res.json({ items: plans.list().filter(p => visible(p, req.planUser)).map(p => serialize(p, req.planUser)) });
  });
  app.post('/api/plan-collections', ...auth, (req, res) => {
    if (!manages(req.planUser)) return res.status(403).json({ error: 'Ruxsat yo‘q.' });
    const name = req.body?.name;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 160) return res.status(400).json({ error: 'To‘plam nomi 1–160 belgidan iborat bo‘lsin.' });
    const p = plans.create({ name: name.trim(), ownerId: req.planUser.id, ownerName: req.planUser.name, accessAccountIds: [] });
    res.status(201).json({ item: serialize(p, req.planUser) });
  });
  app.get('/api/plan-collections/:id', ...auth, (req, res) => {
    const p = plans.get(req.params.id);
    if (!p || !visible(p, req.planUser)) return res.status(404).json({ error: 'To‘plam topilmadi yoki ruxsat bekor qilingan.' });
    res.json({ item: serialize(p, req.planUser) });
  });
  app.patch('/api/plan-collections/:id', ...auth, (req, res) => {
    const p = plans.get(req.params.id);
    if (!p || !manages(req.planUser)) return res.status(404).json({ error: 'To‘plam topilmadi yoki boshqarish huquqi yo‘q.' });
    const patch = { updatedAt: new Date().toISOString() };
    if (Object.hasOwn(req.body, 'name')) {
      if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 160) return res.status(400).json({ error: 'To‘plam nomi noto‘g‘ri.' });
      patch.name = req.body.name.trim();
    }
    if (Object.hasOwn(req.body, 'accessAccountIds')) {
      const ids = req.body.accessAccountIds;
      if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !findById(id))) return res.status(400).json({ error: 'Ro‘yxatda mavjud bo‘lmagan akkaunt bor. Ro‘yxatni yangilang.' });
      patch.accessAccountIds = [...new Set(ids)].filter(id => id !== p.ownerId);
    }
    res.json({ item: serialize(plans.update(p.id, patch), req.planUser) });
  });
  function planAccess(req, res, next) {
    const p = plans.get(req.params.id);
    if (!p || !visible(p, req.planUser)) return res.status(404).json({ error: 'To‘plam topilmadi yoki ruxsat bekor qilingan.' });
    req.plan = p; next();
  }
  const materialStore = registerMaterialRoutes(app, { auth, planAccess, topics });
  function topicData(t, user) {
    return { id: t.id, name: t.name, createdAt: t.createdAt, updatedAt: t.updatedAt,
      hasChanges: (t.revision || 0) > (t.seenBy?.[user.id] || 0) };
  }
  const prefix = '/api/plan-collections/:id/topics';
  app.get(prefix, ...auth, planAccess, (req, res) => res.json({ items: topics.list().filter(t => t.planId === req.plan.id).map(t => topicData(t, req.planUser)) }));
  app.post(prefix, ...auth, planAccess, (req, res) => {
    if (!manages(req.planUser)) return res.status(403).json({ error: 'Faqat muallif mavzu yarata oladi.' });
    if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 160) return res.status(400).json({ error: 'Mavzu nomi 1–160 belgidan iborat bo‘lsin.' });
    const t = topics.create({ planId: req.plan.id, name: req.body.name.trim(), revision: 0, seenBy: {} });
    res.status(201).json({ item: topicData(t, req.planUser) });
  });
  app.patch(prefix + '/:topicId', ...auth, planAccess, (req, res) => {
    const t = topics.get(req.params.topicId);
    if (!t || t.planId !== req.plan.id) return res.status(404).json({ error: 'Mavzu topilmadi.' });
    if (!manages(req.planUser)) return res.status(403).json({ error: 'Faqat muallif mavzuni o‘zgartira oladi.' });
    if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 160) return res.status(400).json({ error: 'Mavzu nomi noto‘g‘ri.' });
    const changed = req.body.name.trim() !== t.name;
    const revision = (t.revision || 0) + (changed ? 1 : 0);
    const item = topics.update(t.id, { name: req.body.name.trim(), revision, updatedAt: changed ? new Date().toISOString() : t.updatedAt, seenBy: { ...t.seenBy, [req.planUser.id]: revision } });
    res.json({ item: topicData(item, req.planUser) });
  });
  app.delete(prefix + '/:topicId', ...auth, planAccess, (req, res) => {
    const t = topics.get(req.params.topicId);
    if (!t || t.planId !== req.plan.id) return res.status(404).json({ error: 'Mavzu topilmadi.' });
    if (!manages(req.planUser)) return res.status(403).json({ error: 'Faqat muallif mavzuni o‘chira oladi.' });
    materialStore.removeTopic(t.id); topics.remove(t.id); res.status(204).end();
  });
  app.post(prefix + '/:topicId/seen', ...auth, planAccess, (req, res) => {
    const t = topics.get(req.params.topicId);
    if (!t || t.planId !== req.plan.id) return res.status(404).json({ error: 'Mavzu topilmadi.' });
    topics.update(t.id, { seenBy: { ...t.seenBy, [req.planUser.id]: t.revision || 0 } });
    res.status(204).end();
  });
  app.delete('/api/plan-collections/:id', ...auth, (req, res) => {
    const p = plans.get(req.params.id);
    if (!p || !manages(req.planUser)) return res.status(404).json({ error: 'To‘plam topilmadi yoki boshqarish huquqi yo‘q.' });
    for (const t of topics.list().filter(t => t.planId === p.id)) { materialStore.removeTopic(t.id); topics.remove(t.id); }
    plans.remove(p.id);
    res.status(204).end();
  });
}
