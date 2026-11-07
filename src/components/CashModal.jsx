import { useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import { fmtMoney, thisMonth, newKey, STATUS_SCHEME } from '../lib/money.js';

// Records one cash-book entry for a student. The idempotency key is made
// once per opened dialog, so a double click or a retry after a dropped
// connection can't take the same money twice — the server hands back the
// first entry instead.
export default function CashModal({ student, balance, settings, onClose, onSaved }) {
  const { tr } = useLanguage();
  const p = tr.payments;
  const key = useRef(newKey());
  const [form, setForm] = useState({ amount: '', method: 'cash', receiptUrl: '', billingMonth: thisMonth(), note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const currency = balance?.currency || student.currency || 'UZS';
  const blocked = balance?.status === 'undetermined' && !settings?.allowUnpriced;
  const amount = Number(form.amount);
  const validAmount = Number.isSafeInteger(amount) && amount > 0;
  const net = balance && balance.status !== 'undetermined' ? (balance.previousDebt + balance.currentDue) - balance.advance : null;
  const after = net === null || !validAmount ? null : net - amount;

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await api('/payments/transactions', { method: 'POST', body: { ...form, amount, studentId: student.id, idempotencyKey: key.current } });
      await onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : p.errorGeneric);
      setBusy(false);
    }
  }

  return (
    <Modal title={p.recordFor(student.name)} onClose={onClose}>
      <form className="panel-form" onSubmit={submit}>
        {balance && (
          <div className="section__note" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span>{p.currentBalance}:</span>
            <Tag scheme={STATUS_SCHEME[balance.status]}>{p.status[balance.status]}</Tag>
            {balance.status === 'undetermined'
              ? <span>{p.reasons[balance.reason] || ''}</span>
              : <span className="mono">{net > 0 ? fmtMoney(net, currency) : net < 0 ? `+${fmtMoney(-net, currency)}` : '0'}</span>}
          </div>
        )}
        {blocked ? (
          <div className="login__error">{p.reasons[balance.reason] || p.undetermined}</div>
        ) : (
          <>
            <div className="panel-form__grid">
              <label className="field">
                <span>{p.amount} ({currency})</span>
                <input type="number" min="1" step="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required autoFocus />
              </label>
              <label className="field">
                <span>{p.method}</span>
                <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                  {Object.entries(p.methods).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>
              <label className="field" style={{ gridColumn: 'span 2' }}>
                <span>{p.receipt}{settings?.requireReceipt ? ' *' : ''}</span>
                <input type="url" value={form.receiptUrl} onChange={(e) => setForm({ ...form, receiptUrl: e.target.value })} placeholder={p.receiptPlaceholder} required={Boolean(settings?.requireReceipt)} />
              </label>
              <label className="field">
                <span>{p.billingMonth}</span>
                <input type="month" value={form.billingMonth} onChange={(e) => setForm({ ...form, billingMonth: e.target.value })} />
              </label>
              <label className="field">
                <span>{p.note}</span>
                <input value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </label>
            </div>
            {after !== null && (
              <div className="section__note">{p.afterPayment}: <b className="mono">{after > 0 ? fmtMoney(after, currency) : after < 0 ? `+${fmtMoney(-after, currency)}` : '0'}</b></div>
            )}
          </>
        )}
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          {!blocked && <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !validAmount}>{busy ? p.saving : p.save}</button>}
        </div>
      </form>
    </Modal>
  );
}
