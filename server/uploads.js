import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { requireAuth, requireRole } from './auth.js';
import { DATA_DIR } from './collection.js';

export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'video/mp4', 'video/webm', 'video/quicktime',
  'image/jpeg', 'image/png',
]);

function classifyFile(mimeType) {
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('image/')) return 'image';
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
      return cb(new Error('Only PDF, JPG/PNG images, and MP4/WebM/MOV video files are allowed'));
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
    originalName: file.originalname,
    storedName: file.filename,
    mimeType: file.mimetype,
    kind: classifyFile(file.mimetype),
    size: file.size,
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
 * or homework.attachments. Both lessons and homework are gated to the
 * same roles today, so this stays generic rather than duplicated per
 * resource.
 */
export function registerFileRoutes(app, { basePath, collection, fieldName, roles }) {
  const prefix = `/api/${basePath}/:id/${fieldName}`;

  app.post(prefix, requireAuth, requireRole(...roles), upload.single('file'), handleUploadError, (req, res) => {
    const record = collection.get(req.params.id);
    if (!record) return res.status(404).json({ error: 'Not found' });
    if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });

    const files = [...(record[fieldName] || []), buildFileMeta(req.file)];
    const updated = collection.update(req.params.id, { [fieldName]: files });
    res.status(201).json({ item: updated });
  });

  app.get(prefix + '/:fileId', requireAuth, requireRole(...roles), (req, res) => {
    const record = collection.get(req.params.id);
    const file = record?.[fieldName]?.find((f) => f.id === req.params.fileId);
    if (!file) return res.status(404).json({ error: 'File not found' });
    res.download(path.join(UPLOAD_DIR, file.storedName), file.originalName);
  });

  app.delete(prefix + '/:fileId', requireAuth, requireRole(...roles), (req, res) => {
    const record = collection.get(req.params.id);
    if (!record) return res.status(404).json({ error: 'Not found' });
    const file = record[fieldName]?.find((f) => f.id === req.params.fileId);
    if (!file) return res.status(404).json({ error: 'File not found' });

    const remaining = record[fieldName].filter((f) => f.id !== req.params.fileId);
    const updated = collection.update(req.params.id, { [fieldName]: remaining });
    deleteStoredFile(file.storedName);
    res.json({ item: updated });
  });
}
