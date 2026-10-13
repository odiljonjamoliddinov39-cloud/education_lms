#!/usr/bin/env node
// Deletes online-imported students whose telegramAccessStatus is
// 'revoked' — their membership was already terminated in the source bot
// system before the import, so they're churned, not currently active.
// Scoped strictly to the 30 groups this import created, so an offline
// student who separately went through Telegram self-registration and
// ended up revoked for an unrelated reason is never touched.
//
// Usage:
//   node remove-revoked-online.mjs                 # dry run
//   node remove-revoked-online.mjs --run
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... node remove-revoked-online.mjs --run

const IMPORTED_GROUP_NAMES = new Set([
  'A0 Qizlar 1-guruh', 'A0 Qizlar 2-guruh', 'A0 Yigitlar 1-guruh', 'A0 Yigitlar 2-guruh',
  'A1 Qizlar 1-guruh', 'A1 Qizlar 2-guruh', 'A1 Qizlar 3-guruh', 'A1 Yigitlar 1-guruh', 'A1 Yigitlar 2-guruh',
  'A2 Qizlar 1-guruh', 'A2 Qizlar 2-guruh', 'A2 Yigitlar 1-guruh', 'A2 Yigitlar 2-guruh',
  'A2+ Qizlar 1-guruh', 'A2+ Qizlar 2-guruh', 'A2+ Yigitlar 1-guruh', 'A2+ Yigitlar 2-guruh',
  'B1 Qizlar 1-guruh', 'B1 Qizlar 2-guruh', 'B1 Yigitlar 1-guruh', 'B1 Yigitlar 2-guruh',
  'B2 Qizlar 1-guruh', 'B2 Qizlar 2-guruh', 'B2 qizlar (Doniyor ustoz)', 'B2 Yigitlar 1-guruh', 'B2 Yigitlar 2-guruh',
  'C1 Qizlar 1-guruh', 'C1 Qizlar 2-guruh', 'C1 Yigitlar 1-guruh', 'C1 Yigitlar 2-guruh',
]);

const RUN = process.argv.includes('--run');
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
  const groupsById = new Map(groups.map((g) => [g.id, g]));

  const toDelete = students.filter((s) => {
    const g = groupsById.get(s.groupId);
    return g && IMPORTED_GROUP_NAMES.has(g.name) && s.telegramAccessStatus === 'revoked';
  });

  console.log('='.repeat(70));
  console.log(RUN ? `EXECUTING against ${API_BASE}` : 'DRY RUN — no changes');
  console.log('='.repeat(70));
  console.log(`Online-imported students with telegramAccessStatus=revoked: ${toDelete.length}`);
  const byGroup = new Map();
  for (const s of toDelete) {
    const name = groupsById.get(s.groupId).name;
    byGroup.set(name, (byGroup.get(name) || 0) + 1);
  }
  for (const [name, count] of [...byGroup.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${name}: ${count}`);
  }
  console.log();
  console.log('Sample of 10:');
  for (const s of toDelete.slice(0, 10)) {
    console.log(`  - ${s.name} | ${groupsById.get(s.groupId).name} | due ${s.dueDate || '—'} | tg ${s.telegramHandle || '(none)'}`);
  }

  if (!RUN) {
    console.log();
    console.log('Dry run complete. Re-run with --run to execute.');
    return;
  }

  console.log();
  console.log('Deleting...');
  let ok = 0;
  for (const s of toDelete) {
    try {
      await call(`/students/${s.id}`, { method: 'DELETE', token });
      ok++;
    } catch (err) {
      console.error(`  FAILED deleting "${s.name}":`, err.message);
    }
  }
  console.log(`Done. ${ok}/${toDelete.length} deleted.`);
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
