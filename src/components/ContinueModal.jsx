import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import { fmtMoney } from '../lib/money.js';

// A probniy student continues in the group: what they paid for the trial is
// taken off the group fee. Shown as a short chain: paid → taken off → result.
export default function ContinueModal({ student, onClose, onDone }) {
  const { tr } = useLanguage();
  const c = tr.trialChain;
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api(`/payments/students/${student.id}/continue-preview`)
      .then((r) => { if (alive) setInfo(r); })
      .catch((err) => { if (alive) setError(err instanceof ApiError ? err.message : c.errorGeneric); });
    return () => { alive = false; };
  }, [student.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    if (busy || !info) return;
    setBusy(true); setError('');
    try {
      await api(`/payments/students/${student.id}/continue`, { method: 'POST' });
      await onDone?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : c.errorGeneric);
      setBusy(false);
    }
  }

  const unknown = info && info.status === 'undetermined';
  return (
    <Modal title={c.title(student.name)} onClose={onClose}>
      <form className="panel-form" onSubmit={submit} data-testid="continue-form">
        <div className="section__note">{c.hint}</div>
        {!info && !error && <div className="section__note">{c.loading}</div>}
        {info && (
          <div className="chain" data-testid="trial-chain">
            <div className="chain__step">
              <div className="chain__label">{c.steps.paid}</div>
              <div className="chain__value mono" data-testid="chain-paid">{fmtMoney(info.trialPaid, info.currency)}</div>
              <div className="chain__note">{c.payments(info.payments)}</div>
            </div>
            <div className="chain__arrow" aria-hidden="true">→</div>
            <div className="chain__step">
              <div className="chain__label">{c.steps.credit}</div>
              <div className="chain__value mono" data-testid="chain-fee">{info.tuition === null ? '—' : fmtMoney(info.tuition, info.currency)}</div>
              <div className="chain__note">{info.lessonsCovered > 0 ? `${c.regularFee} ${c.lessons(info.lessonsCovered)}` : ''}</div>
            </div>
            <div className="chain__arrow" aria-hidden="true">→</div>
            <div className="chain__step chain__step--result">
              <div className="chain__label">{c.steps.result}</div>
              <div className="chain__value mono" data-testid="chain-owed">{unknown ? '—' : info.owedAfter > 0 ? fmtMoney(info.owedAfter, info.currency) : c.nothingOwed}</div>
              <div className="chain__note">{unknown ? '' : `${c.stillOwed}${info.paidUntil ? ` · ${c.paidUntil} ${info.paidUntil}` : ''}`}</div>
            </div>
          </div>
        )}
        {info && info.trialPaid === 0 && <div className="section__note">{c.none}</div>}
        {unknown && <div className="login__error">{c.unknown}</div>}
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          <button type="submit" className="btn btn--primary btn--sm" data-testid="continue-confirm" disabled={busy || !info}>{busy ? c.working : c.confirm}</button>
        </div>
      </form>
    </Modal>
  );
}
