import { requireAuth, requirePermission } from './auth.js';
import { findById } from './store.js';
import { students, isArchived } from './entities.js';
import { todayIso, trialPaidOf } from './payments.js';

// Archive: a student who left is moved out of the working lists instead of
// being deleted. Their record and payment history stay; the Students page
// shows them under its "Archive" filter, where they can be restored.

const REASONS = ['left', 'completed', 'trial_not_joined', 'other'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function registerArchiveRoutes(app, { canManageGroup }) {
  const gate = requirePermission('students');
  const actorName = (req) => findById(req.auth.sub)?.name || '';

  // Nothing is removed from Telegram here: that stays a deliberate step.
  app.post('/api/students/:id/archive', requireAuth, gate, (req, res) => {
    const s = students.get(req.params.id);
    if (!s) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, s.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (isArchived(s)) return res.status(409).json({ error: 'This student is already archived' });
    const reason = req.body?.reason || (s.isTrial ? 'trial_not_joined' : 'left');
    if (!REASONS.includes(reason)) return res.status(400).json({ error: `reason must be one of: ${REASONS.join(', ')}` });
    const when = req.body?.date || todayIso();
    if (!ISO_DATE.test(when) || Number.isNaN(Date.parse(when))) return res.status(400).json({ error: 'Pick a valid date' });
    // A trial that stops keeps what was paid as probniy income (nothing goes back).
    let trialKept = s.trialKept || null;
    if (s.isTrial && reason === 'trial_not_joined') {
      const paid = trialPaidOf(s);
      trialKept = paid.amount > 0 ? { amount: paid.amount, currency: paid.currency, at: when } : null;
    }
    students.update(s.id, {
      trialKept,
      status: 'archived', archivedAt: when, archivedBy: req.auth.sub, archivedByName: actorName(req),
      archiveReason: reason, archiveNote: String(req.body?.note || '').trim().slice(0, 300),
    });
    console.log(`[archive] ${actorName(req)} archived student ${s.id} (${reason})`);
    res.json({ ok: true });
  });

  app.post('/api/students/:id/restore', requireAuth, gate, (req, res) => {
    const s = students.get(req.params.id);
    if (!s) return res.status(404).json({ error: 'Student not found' });
    if (!canManageGroup(req, s.groupId)) return res.status(403).json({ error: 'You are not assigned to this group' });
    if (!isArchived(s)) return res.status(409).json({ error: 'This student is not archived' });
    students.update(s.id, { status: 'active', archivedAt: '', archivedBy: '', archivedByName: '', archiveReason: '', archiveNote: '', trialKept: null });
    console.log(`[archive] ${actorName(req)} restored student ${s.id}`);
    res.json({ ok: true });
  });
}
