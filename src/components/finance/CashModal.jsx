import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import Modal from '../Modal.jsx';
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
  const [auto, setAuto] = useState(true);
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
      setForm((x) => (auto || !x.amount ? { ...x, amount: due ? String(due) : '' } : x));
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

  return (
    <Modal title={f.types[type]} onClose={onClose}>
      <form className="panel-form" onSubmit={submit} data-testid="cash-form">
        {type === 'withdraw' && (
          <div className="section__note" data-testid="withdraw-limit" style={{ fontWeight: 600 }}>
            {limit ? <>{c.limit(money(Math.max(0, limit.limit), f.money))}{limit.free !== null && limit.free < limit.left ? ` · ${c.freeNote}` : ''}</> : c.limitUnknown}
          </div>
        )}
        <div className="panel-form__grid">
          {type !== 'salary' && <label className="field"><span>{c.date}</span><input type="date" required value={form.date} onChange={(e) => set('date', e.target.value)} /></label>}
          <label className="field"><span>{c.amount}</span><input type="number" min="1" step="1" required data-testid="cash-amount" value={form.amount} onChange={(e) => { setAuto(false); set('amount', e.target.value); }} autoFocus /></label>
          {type === 'salary' && (
            <>
              <label className="field" style={{ gridColumn: 'span 2' }}><span>{c.staff}</span>
                <select required data-testid="cash-staff" value={form.staffId} onChange={(e) => set('staffId', e.target.value)}>
                  <option value="">{c.pickStaff}</option>
                  {members.map((m) => <option key={m.userId} value={m.userId}>{m.name} · {m.cat}</option>)}
                </select>
                {suggest && <span className="section__note" data-testid="salary-suggest">{suggest.incomplete ? c.suggestUnknown(suggest.month) : c.suggest(suggest.month, money(suggest.due, f.money), suggest.paid ? money(suggest.paid, f.money) : '', suggest.advance ? money(suggest.advance, f.money) : '')}</span>}
              </label>
              <label className="field" style={{ gridColumn: 'span 2' }}><span>{c.salaryMonth}</span><input type="month" value={form.salaryMonth} placeholder={thisMonth()} onChange={(e) => set('salaryMonth', e.target.value)} /><span className="section__note">{c.salaryMonthHint}</span></label>
            </>
          )}
          {type === 'category' && (
            <label className="field" style={{ gridColumn: 'span 2' }}><span>{c.category}</span>
              <select required value={form.category} onChange={(e) => set('category', e.target.value)}><option value="">{c.pickCategory}</option>{(report?.salaries?.cats || []).map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</select></label>
          )}
          {type === 'expense' && (
            <label className="field" style={{ gridColumn: 'span 2' }}><span>{c.expense}</span>
              <select required data-testid="cash-expense" value={form.category} onChange={(e) => set('category', e.target.value)}><option value="">{c.pickCategory}</option>{expenseNames.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          )}
          {['withdraw', 'cashin'].includes(type) && (
            <label className="field" style={{ gridColumn: 'span 2' }}><span>{type === 'withdraw' ? c.toWhom : c.source}</span><input required value={form.payee} onChange={(e) => set('payee', e.target.value)} /></label>
          )}
          <label className="field"><span>{c.account}</span><select value={form.from} onChange={(e) => set('from', e.target.value)}>{ACCOUNTS.map((a) => <option key={a} value={a}>{f.accounts[a]}</option>)}</select></label>
          {type === 'transfer' && <label className="field"><span>{c.toAccount}</span><select value={form.to} onChange={(e) => set('to', e.target.value)}>{ACCOUNTS.map((a) => <option key={a} value={a}>{f.accounts[a]}</option>)}</select></label>}
          <label className="field" style={{ gridColumn: 'span 2' }}><span>{c.note}</span><input maxLength={200} value={form.note} onChange={(e) => set('note', e.target.value)} /></label>
        </div>
        {error && <div className="login__error" data-testid="cash-error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{c.cancel}</button>
          <button type="submit" className="btn btn--primary btn--sm" data-testid="cash-save" disabled={busy}>{busy ? c.saving : c.save}</button>
        </div>
      </form>
    </Modal>
  );
}
