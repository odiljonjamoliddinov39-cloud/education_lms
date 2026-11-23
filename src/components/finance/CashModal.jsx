import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { thisDate, thisMonth } from '../../lib/money.js';
import { money } from '../../lib/financeUtil.js';

const ACCOUNTS = ['cash', 'card', 'terminal'];

// One entry of the cash book: pay a salary, record an expense, put money in, take money out, or
// move it between cashes. `report` is the current report (categories, people, how much can be withdrawn).
export default function CashModal({ type, report, onClose, onSaved }) {
  const { tr } = useLanguage();
  const f = tr.finance;
  const c = f.cash;
  const [form, setForm] = useState({ date: thisDate(), amount: '', staffId: '', salaryMonth: '', category: '', payee: '', from: 'cash', to: 'card', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const set = (k, v) => setForm((x) => ({ ...x, [k]: v }));

  const members = (report?.salaries?.cats || []).flatMap((cat) => cat.members.map((m) => ({ ...m, cat: cat.name })));
  const expenseNames = [...(report?.expenses?.items || []).map((e) => e.name), ...(report?.salaries?.cats || []).filter((x) => x.rent).map((x) => x.name)];
  const limit = report?.withdrawLimit;
  const selected = members.find((m) => m.userId === form.staffId);
  useEffect(() => { setConfirmed(false); }, [form.amount]);
  // Paying a salary: the amount still due for that month is suggested (and can be changed).
  const [suggest, setSuggest] = useState(null);
  const autoRef = useRef(true); // true until the person types an amount themselves
  useEffect(() => {
    if (type !== 'salary' || !form.staffId) { setSuggest(null); return undefined; }
    const m = form.salaryMonth || thisMonth();
    const [y, mm] = m.split('-').map(Number);
    const last = `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}`;
    let live = true;
    api(`/finance/member/${form.staffId}?from=${m}-01&to=${last}`).then((r) => {
      if (!live) return;
      const due = r.incomplete ? 0 : Math.max(0, Math.round(r.balance));
      setSuggest({ month: m, due, paid: r.paid, advance: r.advance, incomplete: r.incomplete });
      setForm((x) => (autoRef.current || !x.amount ? { ...x, amount: due ? String(due) : '' } : x));
    }).catch(() => {});
    return () => { live = false; };
  }, [type, form.staffId, form.salaryMonth]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    const amount = Number(form.amount);
    if (type === 'transfer' && form.from === form.to) { setError(c.sameAccount); return; }
    if (type === 'withdraw' && limit && amount > Math.max(0, limit.limit) && !confirmed) {
      setError(c.overLimit(money(Math.max(0, limit.limit), f.money))); setConfirmed(true); return;
    }
    setBusy(true);
    try {
      await api('/finance/transactions', { method: 'POST', body: {
        type, amount, date: type === 'salary' ? undefined : form.date, from: form.from, to: type === 'transfer' ? form.to : undefined,
        staffId: type === 'salary' ? form.staffId : undefined, salaryMonth: type === 'salary' ? (form.salaryMonth || undefined) : undefined,
        category: type === 'expense' || type === 'category' ? form.category : undefined, payee: ['withdraw', 'cashin', 'transfer'].includes(type) ? form.payee : undefined, note: form.note,
      } });
      await onSaved?.(); onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false);
    }
  }

  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  const ph = f.cash.ph;
  return (
    <div className="rmodal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="rmodal">
      <div className="rmodal" role="dialog" aria-modal="true" aria-label={f.types[type]}>
        <button type="button" className="rmodal-close" aria-label="×" onClick={onClose}>×</button>
        <form className="rform" onSubmit={submit} data-testid="cash-form">
          {type === 'withdraw' && (
            <p className="lk-limit" data-testid="withdraw-limit">
              {limit ? <>{c.limit(money(Math.max(0, limit.limit), f.money))}{limit.free !== null && limit.free < limit.left ? ` · ${c.freeNote}` : ''}</> : c.limitUnknown}
            </p>
          )}
          <strong style={{ width: '100%' }}>{f.types[type]}</strong>
          {type !== 'salary' && <input className="rinput" type="date" required aria-label={c.date} value={form.date} onChange={(e) => set('date', e.target.value)} />}
          <div className="cash-amount">
            <input className="rinput" type="number" min="1" step="1" required data-testid="cash-amount" placeholder={ph.amount} value={form.amount} onChange={(e) => { autoRef.current = false; set('amount', e.target.value); }} autoFocus />
            {type === 'salary' && suggest && <small className="salary-balance" data-testid="salary-suggest" aria-live="polite">{suggest.incomplete ? c.suggestUnknown(suggest.month) : c.suggest(suggest.month, money(suggest.due, f.money), suggest.paid ? money(suggest.paid, f.money) : '', suggest.advance ? money(suggest.advance, f.money) : '')}</small>}
          </div>
          {type === 'salary' && (
            <>
              <select className="rinput" required data-testid="cash-staff" value={form.staffId} onChange={(e) => set('staffId', e.target.value)}>
                <option value="">{ph.pickStaff}</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
              </select>
              <label>{c.salaryMonth}<input className="rinput" type="month" value={form.salaryMonth} aria-label={c.salaryMonthAria} onChange={(e) => set('salaryMonth', e.target.value)} /><small>{c.salaryMonthHint}</small></label>
            </>
          )}
          {type === 'category' && (
            <select className="rinput" required value={form.category} onChange={(e) => set('category', e.target.value)}><option value="">{c.pickCategory}</option>{(report?.salaries?.cats || []).map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</select>
          )}
          {type === 'expense' && (
            <select className="rinput" required data-testid="cash-expense" value={form.category} onChange={(e) => set('category', e.target.value)}><option value="">{c.pickCategory}</option>{expenseNames.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          )}
          {['withdraw', 'cashin', 'transfer'].includes(type) && (
            <input className="rinput" required value={form.payee} placeholder={type === 'withdraw' ? ph.toWhom : ph.source} onChange={(e) => set('payee', e.target.value)} />
          )}
          <select className="rinput" aria-label={c.account} value={form.from} onChange={(e) => set('from', e.target.value)}>{ACCOUNTS.map((a) => <option key={a} value={a}>{f.accounts[a]}</option>)}</select>
          {type === 'transfer' && <select className="rinput" aria-label={c.toAccount} value={form.to} onChange={(e) => set('to', e.target.value)}>{ACCOUNTS.map((a) => <option key={a} value={a}>{f.accounts[a]}</option>)}</select>}
          <input className="rinput" maxLength={200} placeholder={ph.note} value={form.note} onChange={(e) => set('note', e.target.value)} />
          <button type="button" className="rbtn" onClick={onClose}>{c.cancel}</button>
          <button type="submit" className="rbtn rprimary" data-testid="cash-save" disabled={busy}>{busy ? c.saving : c.save}</button>
          <span id="cashError" data-testid="cash-error" style={{ color: '#ee9090' }}>{error}</span>
        </form>
      </div>
    </div>
  );
}
