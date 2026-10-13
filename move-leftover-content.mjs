#!/usr/bin/env node
// Follow-up to merge-foreign-groups.mjs: two foreign groups had their
// students already removed/reassigned, but couldn't be deleted because
// real lessons/homework were still attached. This moves that content to
// the correct imported group (the same target merge-foreign-groups.mjs
// already resolved for each, from its own dry-run output), then retries
// deleting the now-fully-empty group.
//
// Usage:
//   node move-leftover-content.mjs                 # dry run
//   node move-leftover-content.mjs --run
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... node move-leftover-content.mjs --run

const MOVES = [
  { fromName: 'Nilufar ustoz A2 guruh', toName: 'A2 Qizlar 2-guruh' },
  { fromName: 'A1 1-guruh qizlar Malika ustoz', toName: 'A1 Qizlar 1-guruh' },
];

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
  const { items: lessons } = await call('/lessons', { token });
  const { items: homework } = await call('/homework', { token });
  const groupByName = new Map(groups.map((g) => [g.name, g]));

  console.log('='.repeat(70));
  console.log(RUN ? `EXECUTING against ${API_BASE}` : 'DRY RUN — no changes');
  console.log('='.repeat(70));

  for (const { fromName, toName } of MOVES) {
    const fromGroup = groupByName.get(fromName);
    const toGroup = groupByName.get(toName);
    if (!fromGroup) { console.log(`\n"${fromName}" no longer exists — already cleaned up, skipping.`); continue; }
    if (!toGroup) { console.log(`\n*** "${toName}" not found — cannot move content from "${fromName}", skipping. ***`); continue; }

    const theseLessons = lessons.filter((l) => l.groupId === fromGroup.id);
    const theseHomework = homework.filter((h) => h.groupId === fromGroup.id);
    const stillHasStudents = (await call('/students', { token })).items.some((s) => s.groupId === fromGroup.id);

    console.log(`\n"${fromName}" -> "${toName}": ${theseLessons.length} lesson(s), ${theseHomework.length} homework assignment(s)${stillHasStudents ? ' — *** STILL HAS STUDENTS, investigate before moving ***' : ''}`);

    if (!RUN) continue;
    if (stillHasStudents) { console.log('  Skipped — has students, not safe to delete the group yet.'); continue; }

    for (const l of theseLessons) {
      try {
        await call(`/lessons/${l.id}`, { method: 'PATCH', token, body: { groupId: toGroup.id } });
      } catch (err) {
        console.error(`  FAILED moving lesson "${l.topic}":`, err.message);
      }
    }
    for (const h of theseHomework) {
      try {
        await call(`/homework/${h.id}`, { method: 'PATCH', token, body: { groupId: toGroup.id } });
      } catch (err) {
        console.error(`  FAILED moving homework "${h.title}":`, err.message);
      }
    }
    try {
      await call(`/groups/${fromGroup.id}`, { method: 'DELETE', token });
      console.log(`  Deleted "${fromName}".`);
    } catch (err) {
      console.error(`  Still could not delete "${fromName}":`, err.message);
    }
  }

  if (!RUN) console.log('\nDry run complete. Re-run with --run to execute.');
}

main().catch((err) => { console.error('FATAL:', err); process.exit(1); });
