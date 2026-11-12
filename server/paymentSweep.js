import { students, isArchived, isOnBreak, inactiveGroupIds } from './entities.js';
import { createNotification } from './notifications.js';

// dueDate used to be free text ("Nov 5", "Paid Nov 1") specifically
// because there was nothing that ever compared it to anything — now
// that the Students form collects a real yyyy-mm-dd date, this can
// actually run. Older records that still carry the old free-text value
// just don't match ISO_DATE and are left alone until re-saved with a
// real date, rather than being misread as a date.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// Flips any 'pending' student whose due date has passed into 'overdue'
// and raises the same payment_overdue notification a manual edit would —
// there's no acting staff member for an automatic flip, so it goes out
// unread to every admin instead of being pre-marked read for one.
export function applyOverduePayments() {
  const today = todayIso();
  const offGroups = inactiveGroupIds(); // an inactive group is not chased for payment
  for (const s of students.list()) {
    if (isArchived(s) || isOnBreak(s) || offGroups.has(s.groupId) || s.paymentStatus !== 'pending') continue;
    if (!s.dueDate || !ISO_DATE.test(s.dueDate) || s.dueDate >= today) continue;
    students.update(s.id, { paymentStatus: 'overdue' });
    createNotification({ type: 'payment_overdue', meta: { studentId: s.id, studentName: s.name, amountDue: s.amountDue } });
  }
}
