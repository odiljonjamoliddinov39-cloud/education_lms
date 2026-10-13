#!/usr/bin/env node
// Read-only — reports duplicate groups/students from a repeated
// import-online-data.mjs --run, without changing anything.
// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... node diagnose-duplicates.mjs

const API_BASE = process.env.API_BASE || 'http://localhost:4000/api';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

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

async function main() {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD env vars are required');
  const { token } = await call('/auth/login', { method: 'POST', body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });

  const { items: groups } = await call('/groups', { token });
  const { items: students } = await call('/students', { token });
  const { users } = await call('/users', { token });

  console.log(`Total groups: ${groups.length}`);
  console.log(`Total students: ${students.length}`);
  console.log(`Total staff users: ${users.length}`);
  console.log();

  const onlineGroups = groups.filter((g) => g.mode === 'online');
  console.log(`Online-mode groups: ${onlineGroups.length}`);
  const groupsByName = new Map();
  for (const g of onlineGroups) {
    if (!groupsByName.has(g.name)) groupsByName.set(g.name, []);
    groupsByName.get(g.name).push(g);
  }
  const dupGroupNames = [...groupsByName.entries()].filter(([, list]) => list.length > 1);
  console.log(`Group names with duplicates: ${dupGroupNames.length}`);
  for (const [name, list] of dupGroupNames.slice(0, 5)) {
    console.log(`  - "${name}": ${list.length} copies (ids: ${list.map((g) => g.id).join(', ')})`);
  }
  console.log();

  const onlineStudents = students.filter((s) => s.telegramHandle);
  console.log(`Students with a Telegram link (= imported online students): ${onlineStudents.length}`);

  // publicStudentRecord strips the raw telegramChatId, so dedupe by the
  // telegramHandle string instead — still a reliable real-world identity
  // key since it's derived 1:1 from the chat id/username.
  const byHandle = new Map();
  for (const s of onlineStudents) {
    if (!byHandle.has(s.telegramHandle)) byHandle.set(s.telegramHandle, []);
    byHandle.get(s.telegramHandle).push(s);
  }
  const dupStudents = [...byHandle.entries()].filter(([, list]) => list.length > 1);
  console.log(`Distinct Telegram identities with duplicate student rows: ${dupStudents.length}`);
  for (const [handle, list] of dupStudents.slice(0, 5)) {
    console.log(`  - ${handle}: ${list.length} copies — ${list.map((s) => `${s.name} (${s.id}, group ${s.groupId})`).join(' | ')}`);
  }
  console.log();

  const teacherAccounts = users.filter((u) => u.email?.endsWith('.imported@toshqondiy.local'));
  console.log(`Teacher accounts from this import (by email suffix): ${teacherAccounts.length}`);

  console.log();
  console.log('Full group list (name, mode, id, studentCount):');
  for (const g of groups) console.log(`  ${g.mode === 'online' ? '[online]' : '[offline]'} ${g.name} | ${g.id} | ${g.studentCount} students`);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
