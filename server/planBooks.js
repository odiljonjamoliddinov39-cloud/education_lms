import { createCollection } from './collection.js';
import { requireAuth } from './auth.js';
import { findById } from './store.js';
import { hasPermission } from './roles.js';
import { upload, UPLOAD_DIR, deleteStoredFile, handleUploadError } from './uploads.js';
import { openSync, readSync, closeSync } from 'node:fs';
import path from 'node:path';

export function registerPlanBookRoutes(app) {
  const books = createCollection('planBooks');
  const plans = createCollection('planCollections');
  function staff(req, res, next) {
    const u = findById(req.auth.sub);
    if (!u?.active || (!hasPermission(u.role, 'lessonplans') && !plans.list().some(p => p.ownerId === u.id || p.accessAccountIds?.includes(u.id)))) return res.status(403).json({ error: 'Ruxsat yo‘q.' });
    req.bookUser = u; next();
  }
  const auth = [requireAuth, staff];
  const publicBook = (b, u) => ({ id: b.id, name: b.name, createdAt: b.createdAt, canManage: b.ownerId === u.id || hasPermission(u.role, 'lessonplans') });
  app.get('/api/plan-books', ...auth, (req, res) => res.json({ items: books.list().map(b => publicBook(b, req.bookUser)) }));
  app.post('/api/plan-books', ...auth, (req, res, next) => {
    if (!hasPermission(req.bookUser.role, 'lessonplans')) return res.status(403).json({ error: 'Ruxsat yo‘q.' });
    next();
  }, upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'PDF kitobni tanlang.' });
    let valid = false;
    const fd = openSync(req.file.path, 'r');
    try { const header = Buffer.alloc(1024); const n = readSync(fd, header, 0, 1024, 0); valid = /\.pdf$/i.test(req.file.originalname) && header.subarray(0, n).includes(Buffer.from('%PDF-')); }
    finally { closeSync(fd); }
    if (!valid) { deleteStoredFile(req.file.filename); return res.status(400).json({ error: 'Bu PDF kitob emas.' }); }
    const b = books.create({ name: req.file.originalname, storedName: req.file.filename, ownerId: req.bookUser.id });
    res.status(201).json({ item: publicBook(b, req.bookUser) });
  }, handleUploadError);
  app.get('/api/plan-books/:id/content', ...auth, (req, res) => {
    const b = books.get(req.params.id);
    if (!b) return res.status(404).json({ error: 'Kitob topilmadi.' });
    res.type('application/pdf').set('Content-Disposition', 'attachment').set('X-Content-Type-Options', 'nosniff');
    res.sendFile(path.join(UPLOAD_DIR, b.storedName));
  });
  app.delete('/api/plan-books/:id', ...auth, (req, res) => {
    const b = books.get(req.params.id);
    if (!b || (b.ownerId !== req.bookUser.id && !hasPermission(req.bookUser.role, 'lessonplans'))) return res.status(404).json({ error: 'Kitob topilmadi yoki o‘chirish huquqi yo‘q.' });
    if (createCollection('planTopicMaterials').list().some(m => (m.type === 'book-page' || m.type === 'book-pages') && m.bookId === b.id)) return res.status(409).json({ error: 'Kitob mavzuga biriktirilgan. Avval mavzulardagi belgilarni olib tashlang.' });
    books.remove(b.id); deleteStoredFile(b.storedName); res.status(204).end();
  });
}
