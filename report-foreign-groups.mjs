#!/usr/bin/env node
// Read-only — shows full rosters of groups NOT created by the bot-export
// import, plus full detail on students whose Telegram identity appears
// in more than one group. Makes no changes.
// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... node report-foreign-groups.mjs

const API_BASE = process.env.API_BASE || 'http://localhost:4000/api';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

// Exact names this import creates — straight from Guruhlar.xlsx.
const IMPORTED_GROUP_NAMES = new Set([
  'A0 Qizlar 1-guruh', 'A0 Qizlar 2-guruh', 'A0 Yigitlar 1-guruh', 'A0 Yigitlar 2-guruh',
  'A1 Qizlar 1-guruh', 'A1 Qizlar 2-guruh', 'A1 Qizlar 3-guruh', 'A1 Yigitlar 1-guruh', 'A1 Yigitlar 2-guruh',
  'A2 Qizlar 1-guruh', 'A2 Qizlar 2-guruh', 'A2 Yigitlar 1-guruh', 'A2 Yigitlar 2-guruh',
  'A2+ Qizlar 1-guruh', 'A2+ Qizlar 2-guruh', 'A2+ Yigitlar 1-guruh', 'A2+ Yigitlar 2-guruh',
  'B1 Qizlar 1-guruh', 'B1 Qizlar 2-guruh', 'B1 Yigitlar 1-guruh', 'B1 Yigitlar 2-guruh',
  'B2 Qizlar 1-guruh', 'B2 Qizlar 2-guruh', 'B2 qizlar (Doniyor ustoz)', 'B2 Yigitlar 1-guruh', 'B2 Yigitlar 2-guruh',
  'C1 Qizlar 1-guruh', 'C1 Qizlar 2-guruh', 'C1 Yigitlar 1-guruh', 'C1 Yigitlar 2-guruh',
]);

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

  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const foreignGroups = groups.filter((g) => !IMPORTED_GROUP_NAMES.has(g.name));

  console.log('='.repeat(70));
  console.log(`FOREIGN GROUPS (not created by this import): ${foreignGroups.length}`);
  console.log('='.repeat(70));
  for (const g of foreignGroups) {
    const roster = students.filter((s) => s.groupId === g.id);
    console.log(`\n[${g.mode}] "${g.name}" (${g.id}) — teachers: ${(g.teacherNames || []).join(', ') || '(none)'} — ${roster.length} student(s)`);
    for (const s of roster) {
      console.log(`    - ${s.name} | ${s.paymentStatus} | due ${s.dueDate || '—'} | tg ${s.telegramHandle || '(none)'} | phone ${s.parentPhone || '—'}`);
    }
  }

  console.log();
  console.log('='.repeat(70));
  console.log('PEOPLE WITH MORE THAN ONE STUDENT RECORD (by Telegram identity)');
  console.log('='.repeat(70));
  const onlineStudents = students.filter((s) => s.telegramHandle);
  const byHandle = new Map();
  for (const s of onlineStudents) {
    if (!byHandle.has(s.telegramHandle)) byHandle.set(s.telegramHandle, []);
    byHandle.get(s.telegramHandle).push(s);
  }
  for (const [handle, list] of byHandle.entries()) {
    if (list.length < 2) continue;
    console.log(`\n${handle}:`);
    for (const s of list) {
      const g = groupsById.get(s.groupId);
      const fromImport = g && IMPORTED_GROUP_NAMES.has(g.name);
      console.log(`    - "${s.name}" in "${g?.name || '?'}" [${fromImport ? 'FROM IMPORT' : 'FOREIGN'}] | id ${s.id} | ${s.paymentStatus} | due ${s.dueDate || '—'}`);
    }
  }
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
