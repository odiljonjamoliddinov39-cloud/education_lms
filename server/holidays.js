import { getSetting, setSetting } from './settings.js';

// Public holidays (days off) in Uzbekistan. Lessons are not held on them, so the
// month's lesson days skip them and the next weekday of the group takes their place.
//
// Fixed-date holidays repeat every year. The two Hayit holidays move with the moon and
// are announced each year, so the dates below are the expected ones: check them and
// correct them in Tariff Planning -> Holidays when the official decree comes out.
// Days moved by decree (a holiday that falls on a weekend) are added there too.

export const FIXED = [
  ['01-01', "New Year's Day"],
  ['03-08', "International Women's Day"],
  ['03-21', 'Navruz'],
  ['05-09', 'Day of Remembrance and Honor'],
  ['09-01', 'Independence Day'],
  ['10-01', "Teachers' and Coaches' Day"],
  ['12-08', 'Constitution Day'],
];
// Expected dates of Ramazon Hayit (Eid al-Fitr) and Qurbon Hayit (Eid al-Adha).
export const HAYIT = {
  2025: [['03-30', 'Ramazon Hayit'], ['06-06', 'Qurbon Hayit']],
  2026: [['03-20', 'Ramazon Hayit'], ['05-27', 'Qurbon Hayit']],
  2027: [['03-10', 'Ramazon Hayit'], ['05-17', 'Qurbon Hayit']],
  2028: [['02-27', 'Ramazon Hayit'], ['05-05', 'Qurbon Hayit']],
  2029: [['02-15', 'Ramazon Hayit'], ['04-24', 'Qurbon Hayit']],
  2030: [['02-05', 'Ramazon Hayit'], ['04-14', 'Qurbon Hayit']],
};
const KEY = 'holidayOverrides'; // { 'YYYY-MM-DD': { name, off: true|false } }
const ISO = /^\d{4}-\d{2}-\d{2}$/;

let cache = { at: 0, map: new Map(), overrides: {} };
function load() {
  if (Date.now() - cache.at < 15000) return cache;
  const overrides = getSetting(KEY) || {};
  cache = { at: Date.now(), overrides, map: new Map() };
  return cache;
}
export function resetHolidayCache() { cache = { at: 0, map: new Map(), overrides: {} }; }

// Every holiday of a year, with `off: false` for a built-in one that was switched off.
export function holidaysOfYear(year) {
  const { overrides } = load();
  const rows = new Map();
  for (const [md, name] of FIXED) rows.set(`${year}-${md}`, { date: `${year}-${md}`, name, source: 'builtin', expected: false, off: true });
  for (const [md, name] of HAYIT[year] || []) rows.set(`${year}-${md}`, { date: `${year}-${md}`, name, source: 'builtin', expected: true, off: true });
  for (const [date, o] of Object.entries(overrides)) {
    if (!date.startsWith(`${year}-`)) continue;
    const base = rows.get(date);
    rows.set(date, { date, name: o.name || base?.name || '', source: base ? 'builtin' : 'custom', expected: base?.expected || false, off: o.off !== false });
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function holidayName(date) {
  const c = load();
  let year = c.map.get(date.slice(0, 4));
  if (!year) {
    year = new Map(holidaysOfYear(Number(date.slice(0, 4))).filter((h) => h.off).map((h) => [h.date, h.name]));
    c.map.set(date.slice(0, 4), year);
  }
  return year.get(date) || '';
}
export const isHoliday = (date) => Boolean(holidayName(date));

// ---------- editing ----------
export function validateOverrides(body) {
  const out = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'overrides must be an object' };
  const entries = Object.entries(body);
  if (entries.length > 400) return { error: 'Too many holiday entries' };
  for (const [date, o] of entries) {
    if (!ISO.test(date) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return { error: `${date} is not a valid date` };
    const name = String(o?.name ?? '').trim().slice(0, 80);
    out[date] = { name, off: o?.off !== false };
  }
  return { overrides: out };
}
export function saveOverrides(overrides) {
  setSetting(KEY, overrides);
  resetHolidayCache();
}
export const getOverrides = () => load().overrides;
