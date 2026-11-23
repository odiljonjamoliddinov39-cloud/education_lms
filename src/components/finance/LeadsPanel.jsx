import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../../lib/dataSync.js';
import { money } from '../../lib/financeUtil.js';
import { formatDay } from '../DatePicker.jsx';
import Tag from '../Tag.jsx';

// Trial students of operators. Operators add them and move them through their own stages; the responsible admin
// confirms who came and records the first payment. `sellerId` limits the list to one operator, `admin` shows
// only the trials this person has to confirm.
export default function LeadsPanel({ ctx, sellerId = null, admin = false, canAdd = false, showSeller = false, onChanged }) {
  const { tr, lang } = useLanguage();
  const s = tr.sales.leads;
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [pay, setPay] = useState(null);
  const [busy, setBusy] = useState(false);
  const today = ctx.today;
  const load = useCallback(async () => {
    try { const r = await api(`/sales/leads${sellerId ? `?seller=${sellerId}` : ''}`); setItems(r.items); setError(''); } catch (e) { setError(e.message); }
  }, [sellerId]);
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
    if (l.firstPayment) return <><span className="fin-good">{s.paid(money(l.firstPayment.amount, tr.finance.money))}</span><small>{formatDay(l.firstPayment.date, lang)}{l.auto ? ` · ${s.auto}` : ''}</small></>;
    if (l.canMark && l.trialDate && l.trialDate <= today && (l.stage === 'TRIAL_SET' || l.stage === 'NO_SHOW')) {
      return <div className="row-actions"><button type="button" className="btn btn--primary btn--sm" data-testid="lead-came" disabled={busy} onClick={() => call(l.id, '/trial', 'POST', { attended: true })}>{s.came}</button><button type="button" className="btn btn--ghost btn--sm" data-testid="lead-notcame" disabled={busy} onClick={() => call(l.id, '/trial', 'POST', { attended: false })}>{s.notCame}</button></div>;
    }
    if (l.attended === true && l.canMark) {
      if (pay?.id === l.id) {
        return (
          <div className="row-actions" data-testid="lead-pay-form">
            <input type="number" min="1" data-testid="lead-pay-amount" value={pay.amount} placeholder={s.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
            <input type="date" max={today} data-testid="lead-pay-date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} />
            <button type="button" className="btn btn--primary btn--sm" data-testid="lead-pay-save" disabled={busy} onClick={() => run(async () => { await api(`/sales/leads/${l.id}/payment`, { method: 'POST', body: { amount: Number(pay.amount), date: pay.date } }); setPay(null); })}>{s.save}</button>
          </div>
        );
      }
      return (
        <div className="row-actions"><Tag scheme="good">{s.cameTag}</Tag>
          {l.registeredAt ? <span className="section__note">{s.registeredOn(formatDay(l.registeredAt, lang))}</span> : <button type="button" className="btn btn--ghost btn--sm" data-testid="lead-register" disabled={busy} onClick={() => call(l.id, '/register', 'POST')}>{s.register}</button>}
          <button type="button" className="btn btn--ghost btn--sm" data-testid="lead-pay" onClick={() => setPay({ id: l.id, amount: l.coursePrice || '', date: today })}>{s.pay}</button></div>
      );
    }
    if (l.attended === true) return <Tag scheme="good">{s.cameTag}</Tag>;
    if (l.attended === false) return <Tag scheme="bad">{s.notCameTag}</Tag>;
    if (l.trialDate && l.trialDate <= today) return <span className="section__note">{s.adminWill}</span>;
    return null;
  };

  return (
    <div className="fin-leads" data-testid="leads-panel">
      <div className="fin-leads__head">
        <b>{admin ? s.adminTitle : s.title(rows.length)}</b>
        {canAdd && !form && <button type="button" className="btn btn--primary btn--sm" data-testid="lead-add" onClick={() => setForm(blank())}>{s.add}</button>}
      </div>
      {admin && <div className="section__note">{s.adminHint}</div>}
      {form && (
        <form className="panel-form fin-leadform" data-testid="lead-form" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/sales/leads', { method: 'POST', body: { ...form, trialDate: form.trialDate || null } }); setForm(null); }); }}>
          <div className="panel-form__grid">
            <label className="field"><span>{s.name}</span><input data-testid="lead-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
            <label className="field"><span>{s.phone}</span><input data-testid="lead-phone" inputMode="tel" placeholder="+998 …" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></label>
            <label className="field"><span>{s.format}</span><select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}><option value="offline">{s.offline}</option><option value="online">{s.online}</option></select></label>
            <label className="field"><span>{s.course}</span><select data-testid="lead-course" value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })}>{ctx.courses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.price ? ` · ${money(c.price)}` : ''}</option>)}</select></label>
            <label className="field"><span>{s.stage}</span><select data-testid="lead-stage" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>{ctx.sellerStages.map((c) => <option key={c} value={c}>{stageName(c)}</option>)}</select></label>
            <label className="field"><span>{s.trialDay}</span><input type="date" data-testid="lead-trial-date" min={today} value={form.trialDate} onChange={(e) => setForm({ ...form, trialDate: e.target.value })} /></label>
            {ctx.manager && !sellerId && <label className="field"><span>{s.operator}</span><select value={form.sellerId} onChange={(e) => setForm({ ...form, sellerId: e.target.value })}>{ctx.sellers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
          </div>
          <div className="panel-form__actions"><button type="button" className="btn btn--ghost btn--sm" onClick={() => setForm(null)}>{s.cancel}</button><button type="submit" className="btn btn--primary btn--sm" data-testid="lead-save" disabled={busy}>{s.save}</button></div>
        </form>
      )}
      {error && <div className="login__error" data-testid="leads-error">{error}</div>}
      {items === null && !error && <div className="section__note">{tr.finance.loading}</div>}
      {items && (
        <div className="table-wrap" style={{ boxShadow: 'none' }}>
          <table className="table-cards" data-testid="leads-table">
            <thead><tr><th>{s.student}</th><th>{s.formatCourse}</th>{showSeller && <th>{s.operator}</th>}<th>{s.stage}</th><th>{s.trialDay}</th><th>{s.result}</th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} data-testid="lead-row" data-lead-id={l.id} data-stage={l.stage}>
                  <td data-label={s.student}><b>{l.name}</b><small>{l.phone}</small>{l.duplicate && <small className="fin-bad">{s.duplicate}</small>}{l.source !== 'manual' && <small>{s.from(l.source)}</small>}</td>
                  <td data-label={s.formatCourse}>{l.format === 'online' ? s.online : s.offline}<small>{l.courseName}</small></td>
                  {showSeller && <td data-label={s.operator}>{l.sellerName}</td>}
                  <td data-label={s.stage}>{l.canSetStage
                    ? <select data-testid="lead-stage-select" value={l.stage} disabled={busy} onChange={(e) => call(l.id, '', 'PATCH', { stage: e.target.value })}>{ctx.sellerStages.map((c) => <option key={c} value={c}>{stageName(c)}</option>)}</select>
                    : <Tag scheme={l.stage === 'PAID' || l.stage === 'ATTENDED' ? 'good' : l.stage === 'NO_SHOW' || l.stage === 'JUNK' ? 'bad' : 'neutral'}>{stageName(l.stage)}</Tag>}</td>
                  <td data-label={s.trialDay}>{l.canSetStage ? <input type="date" value={l.trialDate || ''} disabled={busy} onChange={(e) => call(l.id, '', 'PATCH', { trialDate: e.target.value })} /> : (l.trialDate ? formatDay(l.trialDate, lang) : '—')}</td>
                  <td data-label={s.result}>{result(l)}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={showSeller ? 6 : 5} className="section__note">{s.empty}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
