import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

// Reading and writing the JSON data files without ever losing records.
//   * A file that cannot be parsed is NOT treated as empty: that is what used to happen, and the next save then replaced every
//     record with the empty list. It is copied aside once (file.corrupt-<time>) and the read fails loudly instead.
//   * A write goes to a temporary file first and is renamed over the real one, so a crash or a full disk in the middle of a save
//     leaves the old file whole instead of a half-written one.
const preserved = new Set();

export function readJsonFile(file) {
  const text = readFileSync(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch (err) {
    if (!preserved.has(file) && existsSync(file)) {
      preserved.add(file);
      try { copyFileSync(file, `${file}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`); } catch { /* best effort */ }
    }
    throw new Error(`The data file ${file} is damaged and was not read (${err.message}). A copy was kept next to it; restore it from a backup.`);
  }
}

export function writeJsonFile(file, data) {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  renameSync(tmp, file);
}
