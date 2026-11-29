import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, linkSync } from 'node:fs';
import path from 'node:path';
import { createCollection } from './collection.js';
import { requireAuth, requirePermission, requireAnyPermission } from './auth.js';
import { findById } from './store.js';
import { groups, lessons, topics, inactiveGroupIds } from './entities.js';
import { hasPermission, isUnscopedRole } from './roles.js';
import { registerFileRoutes, UPLOAD_DIR, deleteStoredFile } from './uploads.js';
import { getSetting, setSetting } from './settings.js';

// Lesson bases: a reusable folder of lessons (topic + period + materials) for
// one teacher at one level. When a teacher opens a new group, the base is
// pinned to it and its lessons appear in the group as not-yet-taught
// lessons, so nothing has to be typed or uploaded a second time.
//
//   lessonBases  { id, name, level, teacherId, teacherName, source, autoKey }
//   baseLessons  { id, baseId, order, period, topic, materials: [file/link] }
//
// A lesson created from a base carries baseId + baseLessonId (so pinning
// again only adds what is new) and baseOnly: true until the teacher starts
// it (gives it a date). A baseOnly lesson stays hidden from students, from
// Telegram notices and from the group's "has lessons" count.

export const lessonBases = createCollection('lessonBases');
export const baseLessons = createCollection('baseLessons');

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const teacherNameOf = (id) => findById(id)?.name || '';

// Files are never shared between records: deleting a lesson removes its own
// stored files. A hard link gives each record its own name for the same data
// (no second copy on disk); a plain copy is the fallback across file systems.
function cloneMaterial(meta) {
  if (meta.type === 'link') return { ...meta, id: randomUUID() };
  const src = path.join(UPLOAD_DIR, meta.storedName || '');
  if (!meta.storedName || !existsSync(src)) return null;
  const storedName = `${randomUUID()}${path.extname(meta.storedName)}`;
  const dest = path.join(UPLOAD_DIR, storedName);
  try {
    linkSync(src, dest);
  } catch {
    try { copyFileSync(src, dest); } catch { return null; }
  }
  return { ...meta, id: randomUUID(), storedName };
}
const cloneMaterials = (list) => (list || []).map(cloneMaterial).filter(Boolean);

const materialKey = (m) => (m.type === 'link' ? `l:${m.url}` : `f:${norm(m.originalName)}:${m.size}`);

export function baseLessonsOf(baseId) {
  return baseLessons.list().filter((l) => l.baseId === baseId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
}

// Adds the base's lessons that the group does not have yet. Never removes or
// overwrites anything. Returns how many were added / were already there.
export function applyBaseToGroup(group, baseId) {
  const have = new Set(lessons.list().filter((l) => l.groupId === group.id && l.baseLessonId).map((l) => l.baseLessonId));
  let added = 0;
  let already = 0;
  for (const bl of baseLessonsOf(baseId)) {
    if (have.has(bl.id)) { already += 1; continue; }
    lessons.create({
      period: bl.period || '', topic: bl.topic, groupId: group.id, date: '', status: 'draft',
      baseId, baseLessonId: bl.id, baseOnly: true,
      materials: cloneMaterials(bl.materials), attendance: {}, ratings: {},
    });
    added += 1;
  }
  return { added, already };
}

// Lessons that were only seeded from a base and never taught go away with
// their group (or when the teacher unpins and asks for them to be removed).
export function removeUnusedBaseLessons(groupId) {
  let removed = 0;
  for (const l of lessons.list().filter((x) => x.groupId === groupId && x.baseOnly)) {
    for (const m of l.materials || []) if (m.storedName) deleteStoredFile(m.storedName);
    lessons.remove(l.id);
    removed += 1;
  }
  return removed;
}

// Groups the lessons teachers already entered into one folder per teacher and
// level, merging the same topic across that teacher's groups of that level.
export function planAutoBases() {
  const allGroups = new Map(groups.list().map((g) => [g.id, g]));
  const buckets = new Map();
  const taught = lessons.list()
    .filter((l) => !l.baseOnly && clean(l.topic) && allGroups.has(l.groupId))
    .sort((a, b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')));
  for (const l of taught) {
    const g = allGroups.get(l.groupId);
    const teacherId = (g.teacherIds || []).find((id) => findById(id)) || '';
    const level = clean(g.level) || '—';
    const key = `${teacherId}|${norm(level)}`;
    if (!buckets.has(key)) buckets.set(key, { key, teacherId, level, groupNames: new Set(), topics: new Map() });
    const b = buckets.get(key);
    b.groupNames.add(g.name);
    const tk = norm(l.topic);
    if (!tk) continue;
    if (!b.topics.has(tk)) b.topics.set(tk, { topic: clean(l.topic, 300), period: clean(l.period), materials: new Map() });
    const t = b.topics.get(tk);
    for (const m of l.materials || []) if (!t.materials.has(materialKey(m))) t.materials.set(materialKey(m), m);
  }
  return [...buckets.values()].map((b) => ({
    key: b.key, teacherId: b.teacherId, teacherName: b.teacherId ? teacherNameOf(b.teacherId) : '', level: b.level,
    groupNames: [...b.groupNames],
    topics: [...b.topics.values()].map((t) => ({ topic: t.topic, period: t.period, materials: [...t.materials.values()] })),
  }));
}

// Creates (or tops up) one base per teacher and level from the lessons already
// entered. preview: only report. Safe to run again: only missing topics are added.
export function buildBasesFromLessons({ preview = false } = {}) {
  const plan = planAutoBases();
  const report = [];
  for (const p of plan) {
    let base = lessonBases.list().find((b) => b.autoKey === p.key);
    const existing = base ? baseLessonsOf(base.id) : [];
    const known = new Set(existing.map((l) => norm(l.topic)));
    const fresh = p.topics.filter((t) => !known.has(norm(t.topic)));
    report.push({
      teacherName: p.teacherName, level: p.level, groups: p.groupNames,
      lessons: p.topics.length, adding: fresh.length, files: fresh.reduce((n, t) => n + t.materials.length, 0), existed: Boolean(base),
    });
    if (preview || fresh.length === 0) continue;
    if (!base) {
      base = lessonBases.create({
        name: `${p.teacherName || 'No teacher'} · ${p.level}`, level: p.level, teacherId: p.teacherId,
        teacherName: p.teacherName, source: 'auto', autoKey: p.key,
      });
    }
    let order = existing.reduce((n, l) => Math.max(n, (l.order ?? 0) + 1), 0);
    for (const t of fresh) {
      baseLessons.create({ baseId: base.id, order: order++, period: t.period, topic: t.topic, materials: cloneMaterials(t.materials) });
    }
  }
  return {
    preview, folders: report.length, created: report.filter((r) => !r.existed && r.adding).length,
    lessons: report.reduce((n, r) => n + r.adding, 0), report,
  };
}

// One-time, at startup: the first time the server runs with lessons in it, the
// bases are built so the Topics page is not empty. Deleting a base afterwards
// is respected (it is not rebuilt); the button on the Topics page still works.
export function buildBasesOnceAtStartup() {
  if (getSetting('lessonBasesBuilt')) return;
  if (!lessons.list().some((l) => !l.baseOnly && clean(l.topic))) return;
  const r = buildBasesFromLessons();
  setSetting('lessonBasesBuilt', new Date().toISOString());
  console.log(`[lesson-bases] built ${r.created} base(s) with ${r.lessons} lesson(s) from the existing lessons`);
}

function baseSummary(b, pinned) {
  const items = baseLessons.list().filter((l) => l.baseId === b.id);
  return {
    ...b,
    teacherName: b.teacherId ? (teacherNameOf(b.teacherId) || b.teacherName || '') : (b.teacherName || ''),
    lessonCount: items.length,
    fileCount: items.reduce((n, l) => n + (l.materials || []).length, 0),
    pinnedGroups: (pinned.get(b.id) || []).map((g) => ({ id: g.id, name: g.name })),
  };
}

export function registerLessonBaseRoutes(app, { canManageGroup, canManageHomework }) {
  const manage = requirePermission('topics');
  // Anyone who can open the Topics page, the Groups page or the Lessons page.
  const canRead = (req, res, next) => {
    const role = req.auth?.role;
    if (['topics', 'groups', 'lessons'].some((s) => hasPermission(role, s))) return next();
    res.status(403).json({ error: 'You do not have access to this section' });
  };
  const unscopedOnly = (req, res, next) => (isUnscopedRole(req.auth.role) ? next()
    : res.status(403).json({ error: 'Only roles that see every group can build bases from all lessons.' }));
  const pinnedMap = () => {
    const m = new Map();
    const off = inactiveGroupIds();
    for (const g of groups.list()) if (g.baseId && !off.has(g.id)) m.set(g.baseId, [...(m.get(g.baseId) || []), g]);
    return m;
  };

  app.get('/api/lesson-bases', requireAuth, canRead, (req, res) => {
    const pinned = pinnedMap();
    const items = lessonBases.list().map((b) => baseSummary(b, pinned))
      .sort((a, b) => (a.teacherName || '￿').localeCompare(b.teacherName || '￿') || a.level.localeCompare(b.level));
    res.json({ items });
  });

  app.get('/api/lesson-bases/:id', requireAuth, canRead, (req, res) => {
    const b = lessonBases.get(req.params.id);
    if (!b) return res.status(404).json({ error: 'Base not found' });
    res.json({ item: baseSummary(b, pinnedMap()), lessons: baseLessonsOf(b.id) });
  });

  app.post('/api/lesson-bases', requireAuth, manage, (req, res) => {
    const name = clean(req.body?.name, 120);
    const level = clean(req.body?.level, 60);
    if (!name) return res.status(400).json({ error: 'Name is required' });
    if (!level) return res.status(400).json({ error: 'Level is required' });
    const teacherId = clean(req.body?.teacherId, 80);
    if (teacherId && !findById(teacherId)) return res.status(400).json({ error: 'Pick an existing teacher' });
    const row = lessonBases.create({ name, level, teacherId, teacherName: teacherId ? teacherNameOf(teacherId) : '', source: 'manual', autoKey: '' });
    res.status(201).json({ item: baseSummary(row, pinnedMap()) });
  });

  app.patch('/api/lesson-bases/:id', requireAuth, manage, (req, res) => {
    const b = lessonBases.get(req.params.id);
    if (!b) return res.status(404).json({ error: 'Base not found' });
    const patch = {};
    if (req.body?.name !== undefined) {
      patch.name = clean(req.body.name, 120);
      if (!patch.name) return res.status(400).json({ error: 'Name is required' });
    }
    if (req.body?.level !== undefined) {
      patch.level = clean(req.body.level, 60);
      if (!patch.level) return res.status(400).json({ error: 'Level is required' });
    }
    if (req.body?.teacherId !== undefined) {
      const id = clean(req.body.teacherId, 80);
      if (id && !findById(id)) return res.status(400).json({ error: 'Pick an existing teacher' });
      patch.teacherId = id;
      patch.teacherName = id ? teacherNameOf(id) : '';
    }
    res.json({ item: baseSummary(lessonBases.update(b.id, patch), pinnedMap()) });
  });

  // Deleting a base never touches the lessons already given to groups: those
  // have their own copies of everything. Groups pinned to it are unpinned.
  app.delete('/api/lesson-bases/:id', requireAuth, manage, (req, res) => {
    const b = lessonBases.get(req.params.id);
    if (!b) return res.status(404).json({ error: 'Base not found' });
    for (const bl of baseLessonsOf(b.id)) {
      for (const m of bl.materials || []) if (m.storedName) deleteStoredFile(m.storedName);
      baseLessons.remove(bl.id);
    }
    for (const g of groups.list().filter((x) => x.baseId === b.id)) groups.update(g.id, { baseId: '' });
    lessonBases.remove(b.id);
    res.status(204).end();
  });

  // ---- lessons inside a base
  app.post('/api/lesson-bases/:id/lessons', requireAuth, manage, (req, res) => {
    const b = lessonBases.get(req.params.id);
    if (!b) return res.status(404).json({ error: 'Base not found' });
    const topic = clean(req.body?.topic, 300);
    if (!topic) return res.status(400).json({ error: 'Topic is required' });
    const order = baseLessonsOf(b.id).reduce((n, l) => Math.max(n, (l.order ?? 0) + 1), 0);
    const row = baseLessons.create({ baseId: b.id, order, period: clean(req.body?.period), topic, materials: [] });
    res.status(201).json({ item: row });
  });

  app.patch('/api/base-lessons/:id', requireAuth, manage, (req, res) => {
    const bl = baseLessons.get(req.params.id);
    if (!bl) return res.status(404).json({ error: 'Lesson not found' });
    const patch = {};
    if (req.body?.topic !== undefined) {
      patch.topic = clean(req.body.topic, 300);
      if (!patch.topic) return res.status(400).json({ error: 'Topic is required' });
    }
    if (req.body?.period !== undefined) patch.period = clean(req.body.period);
    res.json({ item: baseLessons.update(bl.id, patch) });
  });

  app.delete('/api/base-lessons/:id', requireAuth, manage, (req, res) => {
    const bl = baseLessons.get(req.params.id);
    if (!bl) return res.status(404).json({ error: 'Lesson not found' });
    for (const m of bl.materials || []) if (m.storedName) deleteStoredFile(m.storedName);
    baseLessons.remove(bl.id);
    res.status(204).end();
  });

  registerFileRoutes(app, { basePath: 'base-lessons', collection: baseLessons, fieldName: 'materials', permission: 'topics' });

  // ---- build the first bases from the lessons already entered
  // ?preview=1 only reports what would be created. Running it twice is safe:
  // it only adds topics a folder does not have yet.
  app.post('/api/lesson-bases/build-from-lessons', requireAuth, manage, unscopedOnly, (req, res) => {
    const preview = req.query.preview === '1' || req.body?.preview === true;
    res.json(buildBasesFromLessons({ preview }));
  });


  // ---- topics a homework assignment can be tied to
  // Everything added beforehand for this group, best match first, no repeats:
  // the group's own lessons (taught or seeded from a base), its pinned base,
  // then the shared topic list for its level.
  app.get('/api/homework/topic-options', requireAuth, requireAnyPermission('homework', 'homeworkSupport'), (req, res) => {
    const g = groups.get(String(req.query.groupId || ''));
    if (!g) return res.status(404).json({ error: 'Group not found' });
    if (!canManageHomework(req, g.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const seen = new Set();
    const items = [];
    const add = (name, source) => {
      const n = clean(name, 300);
      const k = norm(n);
      if (!k || seen.has(k)) return;
      seen.add(k);
      items.push({ name: n, source });
    };
    for (const l of lessons.list().filter((x) => x.groupId === g.id)) add(l.topic, 'group');
    if (g.baseId && lessonBases.get(g.baseId)) for (const bl of baseLessonsOf(g.baseId)) add(bl.topic, 'base');
    const level = norm(g.level);
    for (const t of topics.list().sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
      if (!t.level || norm(t.level) === level) add(t.name, 'bank');
    }
    res.json({ items });
  });

  // ---- pin / sync / unpin on a group
  app.post('/api/groups/:id/base', requireAuth, requirePermission('groups'), (req, res) => {
    const g = groups.get(req.params.id);
    if (!g) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, g.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const baseId = clean(req.body?.baseId, 80) || g.baseId;
    if (!baseId || !lessonBases.get(baseId)) return res.status(404).json({ error: 'Base not found' });
    const updated = groups.update(g.id, { baseId });
    res.json({ ...applyBaseToGroup(updated, baseId), baseId });
  });

  // Unpinning keeps every lesson the group already has. With
  // ?removeUnused=1 the not-yet-taught seeded ones are removed as well.
  app.delete('/api/groups/:id/base', requireAuth, requirePermission('groups'), (req, res) => {
    const g = groups.get(req.params.id);
    if (!g) return res.status(404).json({ error: 'Group not found' });
    if (!canManageGroup(req, g.id)) return res.status(403).json({ error: 'You are not assigned to this group' });
    groups.update(g.id, { baseId: '' });
    res.json({ ok: true, removed: req.query.removeUnused === '1' ? removeUnusedBaseLessons(g.id) : 0 });
  });
}
