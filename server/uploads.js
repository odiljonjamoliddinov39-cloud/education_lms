import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { requireAuth, requirePermission } from './auth.js';
import { DATA_DIR } from './collection.js';

export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'video/mp4', 'video/webm', 'video/quicktime',
  'image/jpeg', 'image/png',
  // Voice messages (chat) — MediaRecorder's output varies by browser/OS.
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a', 'audio/aac',
]);

function classifyFile(mimeType) {
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType === 'application/msword' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'doc';
  if (mimeType === 'application/vnd.ms-excel' || mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'sheet';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  return 'other';
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => cb(null, `${randomUUID()}${path.extname(file.originalname)}`),
});

export const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error('Only PDF, DOC/DOCX, XLS/XLSX, JPG/PNG images, and MP4/WebM/MOV video files are allowed'));
    }
    cb(null, true);
  },
});

export function handleUploadError(err, req, res, next) {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File is too large — the limit is 50MB' });
  }
  if (err) return res.status(400).json({ error: err.message || 'Could not upload that file' });
  next();
}

export function buildFileMeta(file) {
  return {
    id: randomUUID(),
    type: 'file',
    originalName: file.originalname,
    storedName: file.filename,
    mimeType: file.mimetype,
    kind: classifyFile(file.mimetype),
    size: file.size,
    uploadedAt: new Date().toISOString(),
  };
}

export function buildLinkMeta({ label, url }) {
  return {
    id: randomUUID(),
    type: 'link',
    kind: 'link',
    label,
    url,
    uploadedAt: new Date().toISOString(),
  };
}

export function deleteStoredFile(storedName) {
  try {
    unlinkSync(path.join(UPLOAD_DIR, storedName));
  } catch {
    // Already gone — nothing to clean up.
  }
}

/**
 * Wires POST (upload), GET (download), and DELETE routes for a
 * "files" array field on a collection record — e.g. lesson.materials
 * or homework.attachments, gated to a single permission section.
 *
 * canManage(req, record), when given, is an extra ownership check run
 * after the permission check — used to scope lesson/homework materials
 * to the teacher(s) actually assigned to that record's group.
 *
 * onFileAdded(record, meta), when given, fires after a file or link is
 * successfully added (not on delete) — used to push a Telegram
 * notification to the affected group without coupling this generic
 * module to student/parent lookups.
 */
export function registerFileRoutes(app, { basePath, collection, fieldName, permission, canManage, onFileAdded }) {
  const prefix = `/api/${basePath}/:id/${fieldName}`;
  const allowed = (req, record) => !canManage || canManage(req, record);

  app.post(prefix, requireAuth, requirePermission(permission), upload.single('file'), handleUploadError, (req, res) => {
    const record = collection.get(req.params.id);
    if (!record) return res.status(404).json({ error: 'Not found' });
    if (!allowed(req, record)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });

    const meta = buildFileMeta(req.file);
    const files = [...(record[fieldName] || []), meta];
    const updated = collection.update(req.params.id, { [fieldName]: files });
    onFileAdded?.(updated, meta);
    res.status(201).json({ item: updated });
  });

  app.get(prefix + '/:fileId', requireAuth, requirePermission(permission), (req, res) => {
    const record = collection.get(req.params.id);
    if (!record || !allowed(req, record)) return res.status(404).json({ error: 'File not found' });
    const file = record[fieldName]?.find((f) => f.id === req.params.fileId);
    if (!file || !file.storedName) return res.status(404).json({ error: 'File not found' });
    res.download(path.join(UPLOAD_DIR, file.storedName), file.originalName);
  });

  app.delete(prefix + '/:fileId', requireAuth, requirePermission(permission), (req, res) => {
    const record = collection.get(req.params.id);
    if (!record) return res.status(404).json({ error: 'Not found' });
    if (!allowed(req, record)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const file = record[fieldName]?.find((f) => f.id === req.params.fileId);
    if (!file) return res.status(404).json({ error: 'File not found' });

    const remaining = record[fieldName].filter((f) => f.id !== req.params.fileId);
    const updated = collection.update(req.params.id, { [fieldName]: remaining });
    if (file.storedName) deleteStoredFile(file.storedName);
    res.json({ item: updated });
  });

  app.post(prefix + '/link', requireAuth, requirePermission(permission), (req, res) => {
    const record = collection.get(req.params.id);
    if (!record) return res.status(404).json({ error: 'Not found' });
    if (!allowed(req, record)) return res.status(403).json({ error: 'You are not assigned to this group' });

    const { label, url } = req.body || {};
    if (!url) return res.status(400).json({ error: 'A URL is required' });
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return res.status(400).json({ error: 'Enter a valid URL' });
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return res.status(400).json({ error: 'Enter a valid URL' });
    }

    const meta = buildLinkMeta({ label: label?.trim() || url, url });
    const files = [...(record[fieldName] || []), meta];
    const updated = collection.update(req.params.id, { [fieldName]: files });
    onFileAdded?.(updated, meta);
    res.status(201).json({ item: updated });
  });
}
