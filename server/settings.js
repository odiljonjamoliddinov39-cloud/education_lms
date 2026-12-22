import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readJsonFile, writeJsonFile } from './safeJson.js';
import path from 'node:path';
import { DATA_DIR } from './collection.js';

// A flat key -> value store for small pieces of app-wide config (like
// third-party integration credentials) that don't fit the list-of-records
// shape createCollection() is built for.
const FILE = path.join(DATA_DIR, 'settings.json');

function readAll() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(FILE)) writeFileSync(FILE, '{}', 'utf8');
  return readJsonFile(FILE); // a damaged file throws (and is kept) instead of reading as empty
}

function writeAll(data) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  writeJsonFile(FILE, data);
}

export function getSetting(key) {
  return readAll()[key];
}

export function setSetting(key, value) {
  const all = readAll();
  all[key] = value;
  writeAll(all);
  return value;
}

export function clearSetting(key) {
  const all = readAll();
  delete all[key];
  writeAll(all);
}
