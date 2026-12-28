import { createReadStream, readdirSync, statSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { requireAuth } from './auth.js';
import { DATA_DIR } from './collection.js';
import { findById } from './store.js';

// A full copy of the system's data in one file, for the Administrator only: every data file (students, payments, groups,
// settings...), and with ?uploads=1 the uploaded files too. The file is a standard .tar.gz archive; it is sent with the
// extension .dt, and renaming it to .tar.gz lets any archive program open it.
//   It holds personal data, password hashes and integration settings: it is only handed to the signed-in Administrator.
const BLOCK = 512;
const octal = (n, width) => n.toString(8).padStart(width - 1, '0') + '\0';

function tarHeader(name, size, mtime) {
  const h = Buffer.alloc(BLOCK);
  h.write(name, 0, 100, 'utf8');
  h.write('0000644\0', 100, 'ascii');
  h.write('0000000\0', 108, 'ascii');
  h.write('0000000\0', 116, 'ascii');
  h.write(octal(size, 12), 124, 'ascii');
  h.write(octal(Math.floor(mtime / 1000), 12), 136, 'ascii');
  h.write('        ', 148, 'ascii'); // checksum placeholder: spaces
  h.write('0', 156, 'ascii');
  h.write('ustar\0', 257, 'ascii');
  h.write('00', 263, 'ascii');
  let sum = 0;
  for (const byte of h) sum += byte;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'ascii');
  return h;
}
const padding = (size) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

// Every file to include: [archive name, absolute path, size, mtime].
function listFiles(withUploads) {
  const out = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.includes('.tmp-')) continue;
      const abs = path.join(dir, entry.name);
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        if (prefix === '' && entry.name === 'backups') continue; // old automatic copies, not part of the data
        if (prefix === '' && entry.name === 'uploads' && !withUploads) continue;
        walk(abs, `${name}/`);
      } else if (entry.isFile() && Buffer.byteLength(name) <= 100) {
        const st = statSync(abs);
        out.push({ name, abs, size: st.size, mtime: st.mtimeMs });
      }
    }
  };
  walk(DATA_DIR, '');
  return out;
}

async function* archive(files, manifest) {
  const m = Buffer.from(manifest, 'utf8');
  yield tarHeader('MANIFEST.txt', m.length, Date.now());
  yield m;
  yield padding(m.length);
  for (const f of files) {
    yield tarHeader(f.name, f.size, f.mtime);
    if (f.size <= 8 * 1024 * 1024) {
      yield readFileSync(f.abs); // data files are small; read in one go so the size in the header always matches
    } else {
      let sent = 0;
      for await (const chunk of createReadStream(f.abs, { end: f.size - 1 })) { sent += chunk.length; yield chunk; }
      if (sent < f.size) yield Buffer.alloc(f.size - sent); // the file shrank while it was read: keep the archive valid
    }
    yield padding(f.size);
  }
  yield Buffer.alloc(BLOCK * 2); // end of archive
}

export function registerBackupRoute(app) {
  app.get('/api/admin/backup', requireAuth, async (req, res) => {
    if (req.auth.role !== 'administrator') return res.status(403).json({ error: 'Only the Administrator can download a backup' });
    const withUploads = req.query.uploads === '1';
    const files = listFiles(withUploads);
    const stamp = new Date().toISOString();
    const who = findById(req.auth.sub)?.email || req.auth.sub;
    const manifest = [
      'Toshqondiy Academy - data backup',
      `Created: ${stamp}`,
      `By: ${who}`,
      `Includes uploaded files: ${withUploads ? 'yes' : 'no'}`,
      'Format: tar.gz archive (this file has the extension .dt; rename it to .tar.gz to open it with an archive program)',
      '',
      ...files.map((f) => `${f.name}\t${f.size} bytes`),
      '',
    ].join('\n');
    console.log(`[backup] ${who} downloaded a full backup (${files.length} files${withUploads ? ', with uploads' : ''})`);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="toshqondiy-backup-${stamp.slice(0, 10)}.dt"`);
    res.setHeader('Cache-Control', 'no-store');
    try {
      await pipeline(Readable.from(archive(files, manifest)), createGzip(), res);
    } catch (err) {
      console.error('[backup] failed:', err.message);
      if (!res.headersSent) res.status(500).json({ error: 'Could not build the backup' }); else res.destroy();
    }
  });
}
