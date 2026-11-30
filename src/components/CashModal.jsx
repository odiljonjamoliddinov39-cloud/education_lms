import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import { IconLink, IconTrash } from './icons.jsx';
import { fmtMoney, newKey } from '../lib/money.js';

// Records a payment for one student. Paying buys lessons and moves the
// student's "paid until" date; the dialog shows where it will land before
// anything is saved. The idempotency key is made once per opened dialog, so
// a double click or a retry can't take the same money twice.
export default function CashModal({ student, account, settings, onClose, onSaved }) {
  const { tr } = useLanguage();
  const c = tr.payments.cash;
  const status = tr.payments.status;
  const key = useRef(newKey());
  const [form, setForm] = useState({ amount: '', method: 'cash', account: '', receiptUrl: '', note: '' });
  // Which cash the money goes into; until chosen it follows the method (transfer → card, card → terminal).
  const autoAccount = form.method === 'transfer' ? 'card' : form.method === 'card' ? 'terminal' : 'cash';
  const accountValue = form.account || autoAccount;
  const [plan, setPlan] = useState(null);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cur = account?.currency || 'UZS';
  const closed = !account || account.status === 'undetermined' || account.status === 'break' || account.tuition === 0;
  const amount = Number(form.amount);
  const validAmount = Number.isSafeInteger(amount) && amount > 0;

  async function loadHistory() {
    try { setHistory((await api(`/payments/students/${student.id}/transactions`)).items); } catch { /* optional */ }
  }
  useEffect(() => { loadHistory(); }, [student.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Where the date will land, as the amount is typed.
  useEffect(() => {
    setPlan(null);
    if (closed || !validAmount) return undefined;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const p = await api('/payments/preview', { method: 'POST', body: { studentId: student.id, amount } });
        if (live) setPlan(p);
      } catch { if (live) setPlan(null); }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [amount, validAmount, closed, student.id]);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError(''); setBusy(true);
    try {
      await api('/payments/transactions', { method: 'POST', body: { ...form, account: accountValue, amount, studentId: student.id, idempotencyKey: key.current } });
      await onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tr.payments.errorGeneric);
      setBusy(false);
    }
  }
  async function voidEntry(t) {
    if (!confirm(c.confirmVoid(fmtMoney(t.amount, t.currency)))) return;
    const reason = prompt(c.voidPrompt);
    if (!reason) return;
    try {
      await api(`/payments/transactions/${t.id}/void`, { method: 'POST', body: { reason } });
      await onSaved?.();
      onClose();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : tr.payments.errorGeneric);
    }
  }

  return (
    <Modal title={c.title(student.name)} onClose={onClose}>
      <form className="panel-form" onSubmit={submit}>
        {account && (
          <div className="section__note" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Tag scheme={{ overdue: 'bad', pending: 'warn', advance: 'accent', paid: 'good', undetermined: 'neutral', break: 'neutral' }[account.status]}>{account.status === 'break' ? tr.study.tag : status[account.status]}</Tag>
            {account.status === 'break' ? <span>{tr.study.cashBlocked}</span> : account.status === 'undetermined' ? <span>{tr.payments.reasons[account.reason]}</span> : (
              <>
                <span>{c.owed}: <b className="mono">{fmtMoney(account.owed, cur)}</b></span>
                {account.advance > 0 && <span>+{fmtMoney(account.advance, cur)}</span>}
                <span>{c.paidUntil}: <b className="mono">{account.dueDate}</b></span>
              </>
            )}
            {account.credit > 0 && <span>{c.credit(fmtMoney(account.credit, cur))}</span>}
          </div>
        )}
        {closed ? (
          <div className="login__error">{c.closed}</div>
        ) : (
          <>
            <div className="panel-form__grid">
              <label className="field">
                <span>{c.amount} ({cur})</span>
                <input type="number" min="1" step="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required autoFocus />
              </label>
              <label className="field">
                <span>{c.method}</span>
                <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                  {Object.entries(c.methods).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>
              <label className="field">
                <span>{c.account}</span>
                <select data-testid="cash-account" value={accountValue} onChange={(e) => setForm({ ...form, account: e.target.value })}>
                  {['cash', 'card', 'terminal'].map((a) => <option key={a} value={a}>{tr.finance.accounts[a]}</option>)}
                </select>
              </label>
              <label className="field" style={{ gridColumn: 'span 2' }}>
                <span>{c.receipt}{settings?.requireReceipt ? ' *' : ''}</span>
                <input type="url" value={form.receiptUrl} onChange={(e) => setForm({ ...form, receiptUrl: e.target.value })} placeholder={c.receiptPlaceholder} required={Boolean(settings?.requireReceipt)} />
              </label>
              <label className="field" style={{ gridColumn: 'span 2' }}>
                <span>{c.note}</span>
                <input value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </label>
            </div>
            {plan && (
              <div className="section__note" data-testid="cash-plan">
                {plan.lessons > 0 ? <b>{c.covers(plan.lessons, plan.newDue)}</b> : <b>{c.coversNone}</b>}
                {plan.credit > 0 && <div>{c.creditLeft(fmtMoney(plan.credit, cur))}</div>}
              </div>
            )}
          </>
        )}
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          {!closed && <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !validAmount}>{busy ? c.saving : c.record}</button>}
        </div>
        {history.length > 0 && (
          <div style={{ marginTop: 6 }}>
            <div className="section__note" style={{ fontWeight: 700, marginBottom: 4 }}>{c.history}</div>
            {history.slice(0, 5).map((t) => (
              <div key={t.id} className="list__sub" style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', opacity: t.voidedAt ? 0.55 : 1 }}>
                <span style={t.voidedAt ? { textDecoration: 'line-through' } : undefined}>{t.createdDate} · <b className="mono">{fmtMoney(t.amount, t.currency)}</b> · {c.lessons(t.lessons || 0)} · {t.dueBefore ? `${t.dueBefore} → ` : '→ '}{t.dueAfter}</span>
                <span className="row-actions">
                  {t.voidedAt && <Tag scheme="bad">{c.voided}</Tag>}
                  {t.receiptUrl && <a className="iconbtn" title={c.openReceipt} href={t.receiptUrl} target="_blank" rel="noreferrer"><IconLink /></a>}
                  {t.canVoid && !t.voidedAt && <button type="button" className="iconbtn" title={c.void} onClick={() => voidEntry(t)}><IconTrash /></button>}
                </span>
              </div>
            ))}
          </div>
        )}
      </form>
    </Modal>
  );
}
