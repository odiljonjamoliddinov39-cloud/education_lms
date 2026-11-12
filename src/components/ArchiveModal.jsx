import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import { thisDate, fmtMoney } from '../lib/money.js';

// Moves one student to the archive, with a reason and the day they left.
export default function ArchiveModal({ student, onClose, onDone }) {
  const { tr } = useLanguage();
  const a = tr.archive;
  const [reason, setReason] = useState(student.isTrial ? 'trial_not_joined' : 'left');
  const [date, setDate] = useState(thisDate());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A stopped trial keeps what was paid as probniy income: say so, with the amount.
  const [trialPaid, setTrialPaid] = useState(null);
  useEffect(() => {
    if (!student.isTrial) return;
    api(`/payments/students/${student.id}/continue-preview`).then((r) => setTrialPaid(r)).catch(() => {});
  }, [student.id, student.isTrial]);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      await api(`/students/${student.id}/archive`, { method: 'POST', body: { reason, date, note } });
      await onDone?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : a.errorGeneric);
      setBusy(false);
    }
  }

  return (
    <Modal title={a.archiveTitle(student.name)} onClose={onClose}>
      <form className="panel-form" onSubmit={submit}>
        <div className="section__note">{a.archiveHint}</div>
        {student.isTrial && reason === 'trial_not_joined' && trialPaid?.trialPaid > 0 && (
          <div className="section__note" data-testid="trial-kept-note" style={{ fontWeight: 600 }}>{tr.trialChain.stopNote(fmtMoney(trialPaid.trialPaid, trialPaid.currency))}</div>
        )}
        <div className="panel-form__grid">
          <label className="field" style={{ gridColumn: 'span 2' }}><span>{a.reason}</span>
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {Object.entries(a.reasons).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className="field"><span>{a.date}</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label className="field"><span>{a.note}</span><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? a.working : a.confirm}</button>
        </div>
      </form>
    </Modal>
  );
}
