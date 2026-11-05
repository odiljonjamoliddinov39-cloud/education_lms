import path from 'node:path';
import { openSync, readSync, closeSync } from 'node:fs';
import { createCollection } from './collection.js';
import { hasPermission } from './roles.js';
import { upload, UPLOAD_DIR, buildFileMeta, deleteStoredFile, handleUploadError } from './uploads.js';

export function registerMaterialRoutes(app, { auth, planAccess, topics }) {
  const materials = createCollection('planTopicMaterials');
  const books = createCollection('planBooks');
  const prefix = '/api/plan-collections/:id/topics/:topicId/materials';
  const view = m => { const { storedName, posterStoredName, topicId, ...item } = m; return { ...item, hasPoster: Boolean(posterStoredName) }; };
  function topicAccess(req, res, next) {
    const topic = topics.get(req.params.topicId);
    if (!topic || topic.planId !== req.plan.id) return res.status(404).json({ error: 'Mavzu topilmadi.' });
    req.topic = topic; next();
  }
  function author(req, res, next) {
    if (!hasPermission(req.planUser.role, 'lessonplans')) return res.status(403).json({ error: 'Faqat muallif material qo‘sha yoki o‘zgartira oladi.' });
    next();
  }
  function changed(req) {
    const t = topics.get(req.topic.id);
    const revision = (t.revision || 0) + 1;
    topics.update(t.id, { revision, updatedAt: new Date().toISOString(), seenBy: { ...t.seenBy, [req.planUser.id]: revision } });
  }
  const gate = [...auth, planAccess, topicAccess];
  app.get(prefix, ...gate, (req, res) => res.json({ items: materials.list().filter(m => m.topicId === req.topic.id).map(view) }));
  app.post(prefix, ...gate, author, (req, res) => {
    if (req.body?.type === 'book-pages') {
      const book = books.get(req.body.bookId), input = req.body.pages;
      if (!book || !Array.isArray(input) || !input.length || input.length > 1000 || input.some(p => !Number.isInteger(p) || p < 1 || p > 100000)) return res.status(400).json({ error: 'Kitob yoki tanlangan betlar noto‘g‘ri.' });
      const pages = [...new Set(input)].sort((a,b) => a-b);
      const clientRequestId = typeof req.body.clientRequestId === 'string' ? req.body.clientRequestId.slice(0,100) : null;
      const existing = clientRequestId && materials.list().find(m => m.topicId === req.topic.id && m.type === 'book-pages' && m.clientRequestId === clientRequestId);
      if (existing) return res.json({ item: view(existing) });
      const m = materials.create({ type: 'book-pages', topicId: req.topic.id, bookId: book.id, bookName: book.name, pages, page: pages[0], clientRequestId });
      changed(req); return res.status(201).json({ item: view(m) });
    }
    if (req.body?.type === 'book-page') {
      const book = books.get(req.body.bookId);
      const page = req.body.page;
      if (!book || !Number.isInteger(page) || page < 1 || page > 100000) return res.status(400).json({ error: 'Kitob yoki bet noto‘g‘ri.' });
      const existing = materials.list().find(m => m.topicId === req.topic.id && m.type === 'book-page' && m.bookId === book.id && m.page === page);
      if (existing) return res.json({ item: view(existing) });
      const m = materials.create({ type: 'book-page', topicId: req.topic.id, bookId: book.id, bookName: book.name, page });
      changed(req); return res.status(201).json({ item: view(m) });
    }
    const text = req.body?.text;
    if (typeof text !== 'string' || !text.trim() || text.length > 10000) return res.status(400).json({ error: 'Matn bo‘sh bo‘lmasin va 10 000 belgidan oshmasin.' });
    const m = materials.create({ topicId: req.topic.id, type: 'text', text: text.trim() });
    changed(req); res.status(201).json({ item: view(m) });
  });
  // Authenticate and check authorship BEFORE writing any uploaded bytes.
  app.post(prefix + '/upload', ...gate, author, upload.single('file'), (req, res) => {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'Fayl tanlang.' });
    // Topic materials use the existing 200 MB multipart ceiling, then a
    // 50 MB media / 200 MB PDF limit. Disk storage keeps bytes out of RAM.
    if (file.size > (file.mimetype === 'application/pdf' ? 200 : 50) * 1024 * 1024) { deleteStoredFile(file.filename); return res.status(400).json({ error: file.mimetype === 'application/pdf' ? 'PDF 200 MB dan oshmasin.' : 'Bitta material 50 MB dan oshmasin.' }); }
    if (file.mimetype === 'application/pdf') {
      const fd = openSync(file.path, 'r'); let valid;
      try { const b = Buffer.alloc(1024); const n = readSync(fd, b, 0, b.length, 0); valid = b.subarray(0, n).includes(Buffer.from('%PDF-')); } finally { closeSync(fd); }
      if (!valid) { deleteStoredFile(file.filename); return res.status(400).json({ error: 'PDF fayl noto‘g‘ri.' }); }
    }
    const quotaMb = Number(process.env.PLAN_MATERIAL_STORAGE_LIMIT_MB || 2048);
    const used = materials.list().reduce((sum, m) => sum + (Number(m.size) || 0) + (Number(m.posterSize) || 0), 0);
    if (Number.isFinite(quotaMb) && quotaMb > 0 && used + file.size > quotaMb * 1024 * 1024) {
      deleteStoredFile(file.filename); return res.status(400).json({ error: 'Materiallar uchun ajratilgan joy to‘lgan. Administratorga murojaat qiling.' });
    }
    const meta = buildFileMeta(file);
    const m = materials.create({ ...meta, topicId: req.topic.id, caption: '' });
    changed(req); res.status(201).json({ item: view(m) });
  }, handleUploadError);
  function videoAccess(req, res, next) {
    const m = materials.get(req.params.materialId);
    if (!m || m.topicId !== req.topic.id || m.kind !== 'video') return res.status(404).json({ error: 'Video topilmadi.' });
    req.material = m; next();
  }
  app.post(prefix + '/:materialId/poster', ...gate, author, videoAccess, upload.single('file'), (req, res) => {
    const f = req.file;
    if (!f) return res.status(400).json({ error: 'Muqova tanlang.' });
    const fd = openSync(f.path, 'r'); let valid;
    try { const b = Buffer.alloc(3); readSync(fd, b, 0, 3, 0); valid = f.mimetype === 'image/jpeg' && b[0] === 255 && b[1] === 216 && b[2] === 255; } finally { closeSync(fd); }
    if (!valid || f.size > 1024 * 1024) { deleteStoredFile(f.filename); return res.status(400).json({ error: 'Muqova JPEG va 1 MB dan kichik bo‘lsin.' }); }
    const quotaMb = Number(process.env.PLAN_MATERIAL_STORAGE_LIMIT_MB || 2048);
    const used = materials.list().reduce((sum, m) => sum + (Number(m.size) || 0) + (Number(m.posterSize) || 0), 0);
    if (Number.isFinite(quotaMb) && quotaMb > 0 && used - (req.material.posterSize || 0) + f.size > quotaMb * 1024 * 1024) { deleteStoredFile(f.filename); return res.status(400).json({ error: 'Materiallar uchun joy to‘lgan.' }); }
    const old = req.material.posterStoredName;
    const item = materials.update(req.material.id, { posterStoredName: f.filename, posterSize: f.size });
    if (old) deleteStoredFile(old);
    res.json({ item: view(item) });
  }, handleUploadError);
  app.get(prefix + '/:materialId/poster', ...gate, videoAccess, (req, res) => {
    if (!req.material.posterStoredName) return res.status(404).json({ error: 'Muqova topilmadi.' });
    res.set('X-Content-Type-Options', 'nosniff').set('Cache-Control', 'private, no-store').type('image/jpeg');
    res.sendFile(path.join(UPLOAD_DIR, req.material.posterStoredName));
  });
  app.patch(prefix + '/:materialId', ...gate, author, (req, res) => {
    const m = materials.get(req.params.materialId);
    if (!m || m.topicId !== req.topic.id) return res.status(404).json({ error: 'Material topilmadi.' });
    const field = m.type === 'text' ? 'text' : 'caption';
    const value = req.body?.[field];
    if (typeof value !== 'string' || value.length > 10000 || (field === 'text' && !value.trim())) return res.status(400).json({ error: 'Matn noto‘g‘ri yoki juda uzun.' });
    const result = materials.update(m.id, { [field]: value.trim(), updatedAt: new Date().toISOString() });
    changed(req); res.json({ item: view(result) });
  });
  app.delete(prefix + '/:materialId', ...gate, author, (req, res) => {
    const m = materials.get(req.params.materialId);
    if (!m || m.topicId !== req.topic.id) return res.status(404).json({ error: 'Material topilmadi.' });
    materials.remove(m.id);
    if (m.storedName) deleteStoredFile(m.storedName);
    if (m.posterStoredName) deleteStoredFile(m.posterStoredName);
    changed(req); res.status(204).end();
  });
  app.get(prefix + '/:materialId/content', ...gate, (req, res) => {
    const m = materials.get(req.params.materialId);
    if (!m || m.topicId !== req.topic.id || !m.storedName) return res.status(404).json({ error: 'Fayl topilmadi.' });
    res.set('X-Content-Type-Options', 'nosniff').set('Cache-Control', 'private, no-store');
    res.download(path.join(UPLOAD_DIR, m.storedName), m.originalName);
  });
  return {
    removeTopic(topicId) {
      for (const m of materials.list().filter(m => m.topicId === topicId)) {
        materials.remove(m.id); if (m.storedName) deleteStoredFile(m.storedName); if (m.posterStoredName) deleteStoredFile(m.posterStoredName);
      }
    },
  };
}
