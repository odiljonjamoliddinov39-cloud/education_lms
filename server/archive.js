import { createCollection } from './collection.js';
import { requireAuth, requirePermission } from './auth.js';
import { hasPermission } from './roles.js';
import { findById } from './store.js';
import { groups, students, isArchived } from './entities.js';
import { balanceFor, todayIso } from './payments.js';

// Archive: students who left (and trial students who didn't join) are
// moved out of the working lists instead of being deleted, with the reason
// and their money history kept. Plus a register of certificates issued.

const certificates = createCollection('certificates');
const REASONS = ['left', 'completed', 'trial_not_joined', 'other'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isHttpUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

export function registerArchiveRoutes(app, { isScopedToOwnGroups, assignedGroupIds, canManageGroup }) {
  const gate = requirePermission('students');
  const actorName = (req) => findById(req.auth.sub)?.name || '';
  function inScope(req, student) {
    if (!isScopedToOwnGroups(req.auth)) return true;
    return new Set(assignedGroupIds(req.auth.sub)).has(student.groupId);
  }

  // Moves a student to the archive. Billing stops from that day unless an
  // end date is already set. Nothing is removed from Telegram here: that
  // stays a deliberate, separate action.
  app.post('/api/students/:id/archive', requireAuth, gate, (req, res) => {
    const s = students.get(req.params.id);
    if (!s) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, s.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (isArchived(s)) return res.status(409).json({ error: 'This student is already archived' });
    const reason = req.body?.reason || (s.isTrial ? 'trial_not_joined' : 'left');
    if (!REASONS.includes(reason)) return res.status(400).json({ error: `reason must be one of: ${REASONS.join(', ')}` });
    const when = req.body?.date || todayIso();
    if (!ISO_DATE.test(when) || Number.isNaN(Date.parse(when))) return res.status(400).json({ error: 'Pick a valid date' });
    const patch = {
      status: 'archived', archivedAt: when, archivedBy: req.auth.sub, archivedByName: actorName(req),
      archiveReason: reason, archiveNote: String(req.body?.note || '').trim().slice(0, 300),
      archiveSetEndedOn: false,
    };
    if (!s.endedOn) { patch.endedOn = when; patch.archiveSetEndedOn = true; }
    students.update(s.id, patch);
    console.log(`[archive] ${actorName(req)} archived student ${s.id} (${reason})`);
    res.json({ ok: true });
  });

  app.post('/api/students/:id/restore', requireAuth, gate, (req, res) => {
    const s = students.get(req.params.id);
    if (!s) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, s.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (!isArchived(s)) return res.status(409).json({ error: 'This student is not archived' });
    const patch = { status: 'active', archivedAt: '', archivedBy: '', archivedByName: '', archiveReason: '', archiveNote: '', archiveSetEndedOn: false };
    // The end date was only set by archiving, so it goes away with it; one
    // an admin typed themselves stays.
    if (s.archiveSetEndedOn) patch.endedOn = '';
    students.update(s.id, patch);
    console.log(`[archive] ${actorName(req)} restored student ${s.id}`);
    res.json({ ok: true });
  });

  // kind: 'students' = inactive students; 'trial' = trial students who left.
  app.get('/api/archive', requireAuth, gate, (req, res) => {
    const trial = req.query.kind === 'trial';
    const canMoney = hasPermission(req.auth.role, 'payments');
    const items = students.list()
      .filter((s) => isArchived(s) && Boolean(s.isTrial) === trial && inScope(req, s))
      .sort((a, b) => String(b.archivedAt).localeCompare(String(a.archivedAt)))
      .map((s) => {
        const certCount = certificates.list().filter((c) => c.studentId === s.id).length;
        return {
          id: s.id, name: s.name, groupId: s.groupId, groupName: groups.get(s.groupId)?.name || '',
          archivedAt: s.archivedAt, archiveReason: s.archiveReason, archiveNote: s.archiveNote, archivedByName: s.archivedByName,
          parentPhone: s.parentPhone || '', certificates: certCount,
          // What they still owe (or have paid ahead) at the point they left.
          balance: canMoney ? (({ status, currency, owed, advance }) => ({ status, currency, owed, advance }))(balanceFor(s)) : undefined,
        };
      });
    res.json({ items });
  });

  // ----- certificates -----
  app.get('/api/certificates', requireAuth, gate, (req, res) => {
    const items = certificates.list()
      .filter((c) => {
        const s = students.get(c.studentId);
        return !s || inScope(req, s);
      })
      .sort((a, b) => String(b.issuedOn).localeCompare(String(a.issuedOn)));
    res.json({ items });
  });
  app.post('/api/certificates', requireAuth, gate, (req, res) => {
    const { studentId, title, issuedOn, note, fileUrl } = req.body || {};
    const s = students.get(studentId);
    if (!s) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, s.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    const name = String(title || '').trim();
    if (!name || name.length > 120) return res.status(400).json({ error: 'Certificate title is required (max 120 characters)' });
    const date = issuedOn || todayIso();
    if (!ISO_DATE.test(date) || Number.isNaN(Date.parse(date))) return res.status(400).json({ error: 'Pick a valid date' });
    const url = String(fileUrl || '').trim();
    if (url && !isHttpUrl(url)) return res.status(400).json({ error: 'Enter a valid link' });
    // A running number makes a printed certificate traceable back to this record.
    const year = date.slice(0, 4);
    const number = `C-${year}-${String(Math.max(0, ...certificates.list().filter((c) => String(c.number).startsWith(`C-${year}-`)).map((c) => Number(c.number.split('-')[2]) || 0)) + 1).padStart(4, '0')}`;
    const row = certificates.create({
      number, studentId: s.id, studentName: s.name, groupName: groups.get(s.groupId)?.name || '',
      title: name, issuedOn: date, note: String(note || '').trim().slice(0, 300), fileUrl: url,
      issuedBy: req.auth.sub, issuedByName: actorName(req),
    });
    res.status(201).json({ item: row });
  });
  app.delete('/api/certificates/:id', requireAuth, gate, (req, res) => {
    const c = certificates.get(req.params.id);
    if (!c) return res.status(404).json({ error: 'Not found' });
    const s = students.get(c.studentId);
    if (s && !canManageGroup(req, s.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    certificates.remove(c.id);
    res.status(204).end();
  });
}
