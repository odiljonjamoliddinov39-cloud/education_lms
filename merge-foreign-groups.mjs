#!/usr/bin/env node
// Reconciles the "foreign" online groups (not created by
// import-online-data.mjs — an earlier, incomplete manual entry of the
// online program) with the properly-imported ones.
//
// For each foreign ONLINE group:
//   - a student whose Telegram identity matches one already in an
//     imported group is deleted (the imported record has real payment data)
//   - the admin accounts that leaked in as "student" rows are deleted
//   - any remaining student (no Telegram match, so not provably a
//     duplicate) is reassigned into whichever imported group that same
//     foreign group's own confirmed duplicates point to — never deleted
//   - the now-empty foreign group is deleted
//
// Foreign OFFLINE groups are never touched — real, pre-existing offline
// program data, unrelated to this reconciliation.
//
// Usage:
//   node merge-foreign-groups.mjs                 # dry run, no changes
//   node merge-foreign-groups.mjs --run            # execute
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... node merge-foreign-groups.mjs --run

const IMPORTED_GROUP_NAMES = new Set([
  'A0 Qizlar 1-guruh', 'A0 Qizlar 2-guruh', 'A0 Yigitlar 1-guruh', 'A0 Yigitlar 2-guruh',
  'A1 Qizlar 1-guruh', 'A1 Qizlar 2-guruh', 'A1 Qizlar 3-guruh', 'A1 Yigitlar 1-guruh', 'A1 Yigitlar 2-guruh',
  'A2 Qizlar 1-guruh', 'A2 Qizlar 2-guruh', 'A2 Yigitlar 1-guruh', 'A2 Yigitlar 2-guruh',
  'A2+ Qizlar 1-guruh', 'A2+ Qizlar 2-guruh', 'A2+ Yigitlar 1-guruh', 'A2+ Yigitlar 2-guruh',
  'B1 Qizlar 1-guruh', 'B1 Qizlar 2-guruh', 'B1 Yigitlar 1-guruh', 'B1 Yigitlar 2-guruh',
  'B2 Qizlar 1-guruh', 'B2 Qizlar 2-guruh', 'B2 qizlar (Doniyor ustoz)', 'B2 Yigitlar 1-guruh', 'B2 Yigitlar 2-guruh',
  'C1 Qizlar 1-guruh', 'C1 Qizlar 2-guruh', 'C1 Yigitlar 1-guruh', 'C1 Yigitlar 2-guruh',
]);
// Rol === 'admin' in the source export — these never belong in the
// student roster at all, imported or foreign.
const ADMIN_NAMES = new Set(['Muhammad Mirqobilov', 'Odiljon Jamoliddinov']);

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

  const importedGroups = groups.filter((g) => IMPORTED_GROUP_NAMES.has(g.name));
  const foreignOnlineGroups = groups.filter((g) => g.mode === 'online' && !IMPORTED_GROUP_NAMES.has(g.name));

  // telegramHandle -> the properly-imported student record for that identity.
  const importedByHandle = new Map();
  for (const s of students) {
    if (!s.telegramHandle) continue;
    const g = groupsById.get(s.groupId);
    if (g && IMPORTED_GROUP_NAMES.has(g.name)) importedByHandle.set(s.telegramHandle, s);
  }

  const plan = [];
  for (const fg of foreignOnlineGroups) {
    const roster = students.filter((s) => s.groupId === fg.id);

    // This group's real target = whichever imported group its own
    // confirmed duplicates point to (majority vote, in case of noise).
    const targetVotes = new Map();
    for (const s of roster) {
      const match = s.telegramHandle ? importedByHandle.get(s.telegramHandle) : null;
      if (!match) continue;
      const g = groupsById.get(match.groupId);
      targetVotes.set(g.name, (targetVotes.get(g.name) || 0) + 1);
    }
    const targetGroupName = [...targetVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const targetGroup = targetGroupName ? importedGroups.find((g) => g.name === targetGroupName) : null;

    for (const s of roster) {
      if (ADMIN_NAMES.has(s.name)) {
        plan.push({ action: 'delete-admin', student: s, group: fg });
        continue;
      }
      const match = s.telegramHandle ? importedByHandle.get(s.telegramHandle) : null;
      if (match) {
        plan.push({ action: 'delete-duplicate', student: s, group: fg, matchedTo: match });
      } else if (targetGroup) {
        plan.push({ action: 'reassign', student: s, group: fg, targetGroup });
      } else {
        plan.push({ action: 'unresolved', student: s, group: fg });
      }
    }
    plan.push({ action: 'delete-group', group: fg });
  }

  console.log('='.repeat(70));
  console.log(RUN ? `EXECUTING against ${API_BASE}` : 'DRY RUN — no changes');
  console.log('='.repeat(70));
  console.log(`Foreign online groups found: ${foreignOnlineGroups.length}`);
  for (const p of plan) {
    if (p.action === 'delete-admin') console.log(`  DELETE (admin leaked in as student): "${p.student.name}" in "${p.group.name}"`);
    else if (p.action === 'delete-duplicate') console.log(`  DELETE (duplicate of "${p.matchedTo.name}" in the import): "${p.student.name}" in "${p.group.name}"`);
    else if (p.action === 'reassign') console.log(`  REASSIGN "${p.student.name}" from "${p.group.name}" -> "${p.targetGroup.name}"`);
    else if (p.action === 'unresolved') console.log(`  *** UNRESOLVED — no target group found, leaving in place: "${p.student.name}" in "${p.group.name}" ***`);
    else if (p.action === 'delete-group') console.log(`  DELETE now-empty group: "${p.group.name}"`);
  }

  if (!RUN) {
    console.log();
    console.log('Dry run complete. Re-run with --run to execute.');
    return;
  }

  console.log();
  console.log('Executing...');
  for (const p of plan) {
    try {
      if (p.action === 'delete-admin' || p.action === 'delete-duplicate') {
        await call(`/students/${p.student.id}`, { method: 'DELETE', token });
      } else if (p.action === 'reassign') {
        await call(`/students/${p.student.id}`, { method: 'PATCH', token, body: { groupId: p.targetGroup.id } });
      } else if (p.action === 'unresolved') {
        console.warn(`  SKIPPED (unresolved): "${p.student.name}" in "${p.group.name}"`);
      } else if (p.action === 'delete-group') {
        await call(`/groups/${p.group.id}`, { method: 'DELETE', token });
      }
    } catch (err) {
      console.error(`  FAILED (${p.action}) on "${p.student?.name || p.group.name}":`, err.message);
    }
  }
  console.log('Done.');
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
