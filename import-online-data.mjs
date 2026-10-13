#!/usr/bin/env node
// One-time migration: imports the external "online groups" bot/payment
// system's export (Userlar/A'zoliklar/To'lovlar/Guruhlar) into this app's
// own students/groups/users collections, with Telegram identity already
// linked. See the dry-run report this prints for exactly what it would do
// before any --run is attempted.
//
// Run this ON THE SERVER (same machine as the backend), from inside the
// education_lms project directory, with the 4 .xlsx files in the SAME
// folder as this script (e.g. both in a scratch subfolder) — that way it
// talks to the backend over localhost and your admin password never
// leaves the machine.
//
// Usage:
//   node import-online-data.mjs                 # dry run, no network calls
//   node import-online-data.mjs --run            # actually executes
//   ADMIN_EMAIL=you@x.com ADMIN_PASSWORD=... node import-online-data.mjs --run
//   (API_BASE defaults to http://localhost:4000/api — override if your port differs)

import ExcelJS from 'exceljs';
import path from 'node:path';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = process.env.XLSX_DIR || SCRIPT_DIR;

// Matched by keyword, not exact filename — whatever these 4 files are
// actually named on disk (uploaded, renamed, re-exported) as long as each
// one's name contains its sheet's Uzbek word somewhere in it.
const FILE_KEYWORDS = { users: 'userlar', memberships: 'azoliklar', payments: 'tolovlar', groups: 'guruhlar' };
function findFile(keyword) {
  const entries = readdirSync(UPLOADS_DIR);
  const match = entries.find((f) => f.toLowerCase().endsWith('.xlsx') && f.toLowerCase().includes(keyword));
  if (!match) {
    throw new Error(`Could not find a .xlsx file containing "${keyword}" in ${UPLOADS_DIR}. Files present: ${entries.join(', ') || '(none)'}`);
  }
  return path.join(UPLOADS_DIR, match);
}
const FILES = Object.fromEntries(Object.entries(FILE_KEYWORDS).map(([key, kw]) => [key, findFile(kw)]));

const RUN = process.argv.includes('--run');
const API_BASE = process.env.API_BASE || 'http://localhost:4000/api';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const STAFF_NAME_PATTERN = /konsult|administrator|\badmin\b|_admin/i;
const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
function generatePassword(length = 12) {
  let out = '';
  for (let i = 0; i < length; i++) out += PASSWORD_CHARS[Math.floor(Math.random() * PASSWORD_CHARS.length)];
  return out;
}

async function readSheet(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = wb.worksheets[0];
  const headers = [];
  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    const values = row.values;
    if (rowNumber === 1) {
      for (let i = 1; i < values.length; i++) headers[i] = String(values[i] ?? '').trim();
      return;
    }
    const obj = {};
    for (let i = 1; i < headers.length; i++) {
      if (!headers[i]) continue;
      let v = values[i];
      if (v && typeof v === 'object' && v.result !== undefined) v = v.result; // formula cell
      obj[headers[i]] = v;
    }
    rows.push(obj);
  });
  return rows;
}

function toIsoDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function cleanPhone(v) {
  if (v === null || v === undefined || v === '') return '';
  const digits = String(Math.round(Number(v)));
  return digits.length >= 9 ? `+${digits}` : '';
}

function cleanUsername(v) {
  if (!v) return null;
  return String(v).trim().replace(/^@/, '') || null;
}

async function main() {
  const [users, memberships, payments, groupsRaw] = await Promise.all([
    readSheet(FILES.users),
    readSheet(FILES.memberships),
    readSheet(FILES.payments),
    readSheet(FILES.groups),
  ]);

  const todayIso = new Date().toISOString().slice(0, 10);

  // ---------- Teachers & admins ----------
  const teacherUsers = users.filter((u) => u.Rol === 'teacher');
  const adminUsers = users.filter((u) => u.Rol === 'admin');

  // ---------- Groups ----------
  const groupPlans = groupsRaw.map((g) => {
    const teacherNames = teacherUsers
      .filter((t) => String(t['Faol guruhlar'] || '').split(',').map((s) => s.trim()).includes(g.Nomi))
      .map((t) => t.Ism);
    return {
      sourceId: g.ID,
      name: g.Nomi,
      level: g.Daraja,
      mode: 'online',
      tgChatId: String(g['Telegram ID']),
      price: Number(g.Narx) || 0,
      discount: Number(g.Chegirma) || 0,
      teacherNames,
      sourceActive: g.Faol === 'ha',
    };
  });
  const groupByName = new Map(groupPlans.map((g) => [g.name, g]));

  // ---------- Students ----------
  const staffPattern = STAFF_NAME_PATTERN;
  const studentCandidates = users.filter((u) => u.Rol === 'student');
  const staffLikeExcluded = studentCandidates.filter((u) => staffPattern.test(String(u.Ism || '')));
  const staffLikeIds = new Set(staffLikeExcluded.map((u) => u.ID));
  const realCandidates = studentCandidates.filter((u) => !staffLikeIds.has(u.ID));

  const membershipsByUser = new Map();
  for (const m of memberships) {
    if (m['User ID'] == null) continue;
    const uid = Number(m['User ID']);
    if (!membershipsByUser.has(uid)) membershipsByUser.set(uid, []);
    membershipsByUser.get(uid).push(m);
  }

  const noMembershipEver = [];
  const multiActiveFlagged = [];
  const unmatchedGroup = [];
  const studentPlans = [];

  for (const u of realCandidates) {
    const rows = membershipsByUser.get(u.ID) || [];
    if (rows.length === 0) {
      noMembershipEver.push(u);
      continue;
    }
    const activeRows = rows.filter((r) => r.Holat === 'active');
    if (activeRows.length > 1) multiActiveFlagged.push({ user: u, count: activeRows.length });

    // Latest row by "Qo'shilgan" (joined date) represents their current
    // standing — whether that's an active membership or the most recent
    // one they were revoked from.
    const sorted = [...rows].sort((a, b) => {
      const da = toIsoDate(a["Qo'shilgan"]) || '';
      const db = toIsoDate(b["Qo'shilgan"]) || '';
      return db.localeCompare(da);
    });
    const latest = sorted[0];

    const group = groupByName.get(latest.Guruh);
    if (!group) {
      unmatchedGroup.push({ user: u, groupName: latest.Guruh });
      continue;
    }

    const dueDate = toIsoDate(latest.Tugaydi);
    let paymentStatus;
    let telegramAccessStatus;
    if (latest.Holat === 'revoked') {
      paymentStatus = 'overdue';
      telegramAccessStatus = 'revoked';
    } else {
      const covered = Boolean(dueDate) && dueDate >= todayIso;
      paymentStatus = covered ? 'paid' : 'overdue';
      telegramAccessStatus = covered ? 'active' : 'overdue';
    }

    studentPlans.push({
      sourceId: u.ID,
      name: `${u.Ism || ''} ${u.Familiya || ''}`.trim() || `User ${u.ID}`,
      groupName: group.name,
      parentPhone: cleanPhone(u.Telefon),
      telegramChatId: String(u['Telegram ID']),
      telegramUsername: cleanUsername(u.Username),
      paymentStatus,
      amountDue: paymentStatus === 'paid' ? 0 : Math.max(0, group.price - group.discount),
      discount: group.discount,
      currency: 'UZS',
      dueDate: dueDate || '',
      telegramAccessStatus,
      frozen: latest.Muzlatilgan === 'ha',
      membershipHolat: latest.Holat,
    });
  }

  // ---------- Report ----------
  console.log('='.repeat(70));
  console.log(RUN ? `EXECUTING against ${API_BASE}` : 'DRY RUN — no network calls, no data written');
  console.log('='.repeat(70));
  console.log();
  console.log(`Groups to import: ${groupPlans.length}`);
  console.log(`Teacher accounts to create: ${teacherUsers.length}`);
  console.log(`Admin accounts in source (excluded entirely): ${adminUsers.length} — ${adminUsers.map((a) => a.Ism).join(', ')}`);
  console.log();
  console.log(`Student rows tagged 'student' in source: ${studentCandidates.length}`);
  console.log(`  Excluded as staff/consultant by name pattern: ${staffLikeExcluded.length}`);
  for (const u of staffLikeExcluded) console.log(`    - [${u.ID}] "${u.Ism}" (@${cleanUsername(u.Username) || '—'})`);
  console.log(`  Never had any group membership (pure sign-up, not a real student): ${noMembershipEver.length}`);
  console.log(`  Unmatched group name (would be skipped, needs manual fix): ${unmatchedGroup.length}`);
  for (const x of unmatchedGroup) console.log(`    - [${x.user.ID}] "${x.user.Ism}" -> group "${x.groupName}"`);
  console.log(`  Multiple ACTIVE memberships at once (picked latest by join date): ${multiActiveFlagged.length}`);
  for (const x of multiActiveFlagged) console.log(`    - [${x.user.ID}] "${x.user.Ism}" had ${x.count} simultaneous active memberships`);
  console.log();
  console.log(`>>> STUDENTS TO IMPORT: ${studentPlans.length} <<<`);
  const statusCounts = studentPlans.reduce((acc, s) => {
    acc[s.telegramAccessStatus] = (acc[s.telegramAccessStatus] || 0) + 1;
    return acc;
  }, {});
  console.log('  telegramAccessStatus breakdown:', statusCounts);
  const frozenCount = studentPlans.filter((s) => s.frozen).length;
  console.log(`  frozen memberships (imported as their date-derived status; review separately): ${frozenCount}`);
  const missingDueDate = studentPlans.filter((s) => !s.dueDate).length;
  console.log(`  missing dueDate (no Tugaydi on their latest membership): ${missingDueDate}`);
  const missingUsername = studentPlans.filter((s) => !s.telegramUsername).length;
  console.log(`  no Telegram username (will show numeric id as the Telegram column fallback): ${missingUsername}`);
  console.log();
  console.log('Sample of 5 mapped student records:');
  for (const s of studentPlans.slice(0, 5)) {
    console.log(`  - ${s.name} | group: ${s.groupName} | ${s.paymentStatus}/${s.telegramAccessStatus} | due ${s.dueDate || '—'} | amountDue ${s.amountDue} | tg @${s.telegramUsername || '(id only)'} ${s.telegramChatId}`);
  }
  console.log();
  console.log('Teachers to create as real staff accounts:');
  for (const t of teacherUsers) {
    const email = `${cleanUsername(t.Username) || t.ID}.imported@toshqondiy.local`.toLowerCase();
    console.log(`  - ${t.Ism} (@${cleanUsername(t.Username) || '—'}) -> email ${email}, teaches: ${t['Faol guruhlar'] || '(none listed)'}`);
  }
  console.log();
  console.log('Groups with NO teacher resolved from the Faol guruhlar reverse-match:');
  for (const g of groupPlans.filter((g) => g.teacherNames.length === 0)) console.log(`  - ${g.name}`);

  if (!RUN) {
    console.log();
    console.log('Dry run complete. Re-run with --run (and API_BASE/ADMIN_EMAIL/ADMIN_PASSWORD set) to execute.');
    return;
  }

  // ---------- Execution ----------
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD env vars are required to --run');

  async function call(p, { method = 'GET', token, body } = {}) {
    const res = await fetch(`${API_BASE}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text; }
    if (!res.ok) throw new Error(`${method} ${p} -> ${res.status}: ${JSON.stringify(json)}`);
    return json;
  }

  const { token } = await call('/auth/login', { method: 'POST', body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  console.log('Authenticated as admin.');

  const createdTeachers = []; // { name, userId }
  for (const t of teacherUsers) {
    const email = `${cleanUsername(t.Username) || t.ID}.imported@toshqondiy.local`.toLowerCase();
    const password = generatePassword();
    try {
      const { user } = await call('/users', { method: 'POST', token, body: { name: t.Ism, email, password, role: 'teacher' } });
      createdTeachers.push({ name: t.Ism, userId: user.id, email, password, groupNames: String(t['Faol guruhlar'] || '').split(',').map((s) => s.trim()).filter(Boolean) });
      console.log(`Created teacher: ${t.Ism} <${email}> / ${password}`);
    } catch (err) {
      console.error(`FAILED to create teacher ${t.Ism}:`, err.message);
    }
  }

  const createdGroups = new Map(); // name -> { id, ...}
  for (const g of groupPlans) {
    const teacherIds = createdTeachers.filter((t) => t.groupNames.includes(g.name)).map((t) => t.userId);
    try {
      const { item } = await call('/groups', { method: 'POST', token, body: { name: g.name, level: g.level, mode: 'online', tgChatId: g.tgChatId, teacherIds, sessions: [] } });
      createdGroups.set(g.name, item);
      console.log(`Created group: ${g.name} (${item.id})`);
    } catch (err) {
      console.error(`FAILED to create group ${g.name}:`, err.message);
    }
  }

  let successCount = 0;
  for (const s of studentPlans) {
    const group = createdGroups.get(s.groupName);
    if (!group) {
      console.error(`SKIP ${s.name}: group "${s.groupName}" was not created`);
      continue;
    }
    try {
      const { item } = await call('/students', {
        method: 'POST', token,
        body: {
          name: s.name, groupId: group.id, paymentStatus: s.paymentStatus, amountDue: s.amountDue,
          discount: s.discount, currency: s.currency, dueDate: s.dueDate, parentPhone: s.parentPhone,
        },
      });
      await call(`/students/${item.id}/telegram-link`, {
        method: 'POST', token,
        body: { telegramChatId: s.telegramChatId, telegramUsername: s.telegramUsername, telegramAccessStatus: s.telegramAccessStatus },
      });
      successCount++;
    } catch (err) {
      console.error(`FAILED to import student ${s.name}:`, err.message);
    }
  }
  console.log();
  console.log(`Done. ${successCount}/${studentPlans.length} students imported, ${createdGroups.size}/${groupPlans.length} groups created, ${createdTeachers.length}/${teacherUsers.length} teachers created.`);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
