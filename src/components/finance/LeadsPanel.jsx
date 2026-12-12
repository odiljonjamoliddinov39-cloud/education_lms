import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../../lib/dataSync.js';
import { money } from '../../lib/financeUtil.js';
import { formatDay } from '../DatePicker.jsx';

// Trial students of operators. Operators add them and move them through their own stages; the responsible admin
// confirms who came and records the first payment. `sellerId` limits the list to one operator, `admin` shows
// only the trials this person has to confirm.
export default function LeadsPanel({ ctx, sellerId = null, adminId = null, admin = false, canAdd = false, showSeller = false, onChanged }) {
  const { tr, lang } = useLanguage();
  const s = tr.sales.leads;
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [pay, setPay] = useState(null);
  const [busy, setBusy] = useState(false);
  const today = ctx.today;
  const load = useCallback(async () => {
    try { const r = await api(`/sales/leads${sellerId ? `?seller=${sellerId}` : adminId ? `?admin=${adminId}` : ''}`); setItems(r.items); setError(''); } catch (e) { setError(e.message); }
  }, [sellerId, adminId]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);

  async function run(fn) {
    setBusy(true); setError('');
    try { await fn(); await load(); await onChanged?.(); } catch (e) { setError(e instanceof ApiError ? e.message : tr.finance.errorGeneric); } finally { setBusy(false); }
  }
  const call = (id, path, method, body) => run(() => api(`/sales/leads/${id}${path}`, { method, body }));
  const blank = () => ({ name: '', phone: '', format: 'offline', courseId: ctx.courses[0]?.id || '', stage: 'TRIAL_SET', trialDate: '', sellerId: sellerId || ctx.sellers[0]?.id || '' });
  const stageName = (code) => tr.sales.stages[code] || code;

  let rows = items || [];
  if (admin) rows = rows.filter((l) => l.canMark && ((l.trialDate && l.trialDate <= today && !l.firstPayment && l.stage !== 'NO_SHOW') || (l.attended === true && !l.firstPayment)));

  const result = (l) => {
    if (l.firstPayment) return <><span className="lk-ok">{s.paid(money(l.firstPayment.amount, tr.finance.money))}</span><small>{formatDay(l.firstPayment.date, lang)}{l.auto ? ` · ${s.auto}` : ''}</small></>;
    if (l.canMark && l.trialDate && l.trialDate <= today && (l.stage === 'TRIAL_SET' || l.stage === 'NO_SHOW')) {
      return <div className="lk-actions"><button type="button" className="rbtn rprimary" data-testid="lead-came" disabled={busy} onClick={() => call(l.id, '/trial', 'POST', { attended: true })}>{s.came}</button><button type="button" className="rbtn" data-testid="lead-notcame" disabled={busy} onClick={() => call(l.id, '/trial', 'POST', { attended: false })}>{s.notCame}</button></div>;
    }
    if (l.attended === true && l.canMark) {
      if (pay?.id === l.id) {
        return (
          <div className="lk-actions" data-testid="lead-pay-form">
            <input className="rinput" type="number" min="1" data-testid="lead-pay-amount" value={pay.amount} placeholder={s.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
            <input className="rinput" type="date" max={today} data-testid="lead-pay-date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} />
            <button type="button" className="rbtn rprimary" data-testid="lead-pay-save" disabled={busy} onClick={() => run(async () => { await api(`/sales/leads/${l.id}/payment`, { method: 'POST', body: { amount: Number(pay.amount), date: pay.date } }); setPay(null); })}>{s.save}</button>
          </div>
        );
      }
      return (
        <div className="lk-actions"><span className="lk-ok">{s.cameTag}</span>
          {l.registeredAt ? <span className="rmuted">{s.registeredOn(formatDay(l.registeredAt, lang))}</span> : <button type="button" className="rbtn" data-testid="lead-register" disabled={busy} onClick={() => call(l.id, '/register', 'POST')}>{s.register}</button>}
          <button type="button" className="rbtn" data-testid="lead-pay" onClick={() => setPay({ id: l.id, amount: l.coursePrice || '', date: today })}>{s.pay}</button></div>
      );
    }
    if (l.attended === true) return <span className="lk-ok">{s.cameTag}</span>;
    if (l.attended === false) return <span className="lk-warn">{s.notCameTag}</span>;
    if (l.trialDate && l.trialDate <= today) return <span className="rmuted">{s.adminWill}</span>;
    return null;
  };

  return (
    <div className="lk-leads" data-testid="leads-panel">
      <div className="lk-leads-head">
        <b>{admin ? s.adminTitle : s.title(rows.length)}</b>
        {canAdd && !form && <button type="button" className="rbtn rprimary" data-testid="lead-add" onClick={() => setForm(blank())}>{s.add}</button>}
      </div>
      {admin && <p className="rmuted">{s.adminHint}</p>}
      {form && (
        <form className="lk-lead-form" data-testid="lead-form" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/sales/leads', { method: 'POST', body: { ...form, trialDate: form.trialDate || null } }); setForm(null); }); }}>
          <input className="rinput" data-testid="lead-name" placeholder={s.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input className="rinput" data-testid="lead-phone" inputMode="tel" placeholder="+998 …" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
          <select className="rinput" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}><option value="offline">{s.offline}</option><option value="online">{s.online}</option></select>
          <select className="rinput" data-testid="lead-course" value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })}>{ctx.courses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.price ? ` · ${money(c.price)}` : ''}</option>)}</select>
          <select className="rinput" data-testid="lead-stage" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>{ctx.sellerStages.map((c) => <option key={c} value={c}>{stageName(c)}</option>)}</select>
          <label className="lk-inline">{s.trialDay} <input className="rinput" type="date" data-testid="lead-trial-date" min={today} value={form.trialDate} onChange={(e) => setForm({ ...form, trialDate: e.target.value })} /></label>
          {ctx.manager && !sellerId && <select className="rinput" aria-label={s.operator} value={form.sellerId} onChange={(e) => setForm({ ...form, sellerId: e.target.value })}>{ctx.sellers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
          <div className="lk-form-btns"><button type="button" className="rbtn" onClick={() => setForm(null)}>{s.cancel}</button><button type="submit" className="rbtn rprimary" data-testid="lead-save" disabled={busy}>{s.save}</button></div>
        </form>
      )}
      {error && <p className="lk-warn" data-testid="leads-error">{error}</p>}
      {items === null && !error && <p className="rmuted">{tr.finance.loading}</p>}
      {items && (
        <div className="lk-scroll">
          <table className="lk-table" data-testid="leads-table">
            <thead><tr><th>{s.student}</th><th>{s.formatCourse}</th>{showSeller && <th>{s.operator}</th>}<th>{s.stage}</th><th>{s.trialDay}</th><th>{s.result}</th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} data-testid="lead-row" data-lead-id={l.id} data-stage={l.stage}>
                  <td><b>{l.name}</b><small>{l.phone}</small>{l.duplicate && <small className="lk-warn">{s.duplicate}</small>}{l.source !== 'manual' && <small>{s.from(l.source)}</small>}</td>
                  <td>{l.format === 'online' ? s.online : s.offline}<small>{l.courseName}</small></td>
                  {showSeller && <td>{l.sellerName}</td>}
                  <td>{l.canSetStage
                    ? <select className="rinput" data-testid="lead-stage-select" value={l.stage} disabled={busy} onChange={(e) => call(l.id, '', 'PATCH', { stage: e.target.value })}>{ctx.sellerStages.map((c) => <option key={c} value={c}>{stageName(c)}</option>)}</select>
                    : <span className={`lk-stage lk-stage--${l.stage}`}>{stageName(l.stage)}</span>}</td>
                  <td>{l.canSetStage ? <input className="rinput" type="date" value={l.trialDate || ''} disabled={busy} onChange={(e) => call(l.id, '', 'PATCH', { trialDate: e.target.value })} /> : (l.trialDate ? formatDay(l.trialDate, lang) : '—')}</td>
                  <td>{result(l)}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={showSeller ? 6 : 5} className="rmuted">{s.empty}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
