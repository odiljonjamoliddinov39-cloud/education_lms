import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readJsonFile, writeJsonFile } from './safeJson.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Overridable so a host's persistent disk (e.g. Render Disks) can be
// mounted somewhere else and pointed here — defaults to the local folder
// for dev.
export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

function ensureFile(file) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(file)) writeFileSync(file, '[]', 'utf8');
}

/**
 * A tiny file-backed JSON collection. Good enough for a local/dev-scale
 * app; the API surface (list/get/create/update/remove) is what would stay
 * the same if this were later swapped for a real database.
 */
export function createCollection(name) {
  const file = path.join(DATA_DIR, `${name}.json`);

  function readAll() {
    ensureFile(file);
    return readJsonFile(file); // a damaged file throws (and is kept) instead of reading as empty
  }

  function writeAll(rows) {
    ensureFile(file);
    writeJsonFile(file, rows);
  }

  return {
    list: () => readAll(),
    get: (id) => readAll().find((row) => row.id === id) ?? null,
    create: (fields) => {
      const rows = readAll();
      const row = { id: randomUUID(), createdAt: new Date().toISOString(), ...fields };
      rows.push(row);
      writeAll(rows);
      return row;
    },
    update: (id, patch) => {
      const rows = readAll();
      const idx = rows.findIndex((row) => row.id === id);
      if (idx === -1) return null;
      rows[idx] = { ...rows[idx], ...patch };
      writeAll(rows);
      return rows[idx];
    },
    remove: (id) => {
      const rows = readAll();
      const next = rows.filter((row) => row.id !== id);
      writeAll(next);
      return next.length !== rows.length;
    },
    // Escape hatch for callers (like users.json) that need bespoke queries.
    _readAll: readAll,
    _writeAll: writeAll,
  };
}
