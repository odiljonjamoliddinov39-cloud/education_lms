import { useState } from 'react';
import { api } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { money } from '../../lib/financeUtil.js';
import { formatDay } from '../DatePicker.jsx';
import { IconEye, IconEyeOff } from '../icons.jsx';
import LeadsPanel from './LeadsPanel.jsx';

// An operator's month: leads, trials, who stayed, how the pay was worked out, today's plan and the trial students.
export default function SalesCard({ data, sales, ctx, manager, onChanged }) {
  const { tr, lang } = useLanguage();
  const f = tr.finance; const s = tr.sales.card;
  const [goal, setGoal] = useState({ trial: sales.today.goal.trial ?? '', sale: sales.today.goal.sale ?? '' });
  const [err, setErr] = useState('');
  const rate = (r) => (r.unit === 'percent' ? `${r.value}%` : money(r.value, f.money));
  const chek = (label, c) => (c ? <small className="fin-chek" data-testid="chek">{label}: <b>{rate(c.rate)}</b>{c.next ? ` · ${s.nextChek(rate(c.next.rate), c.next.left)}` : ` · ${s.topChek}`}</small> : null);
  const lamp = (label, done, plan) => {
    if (!plan) return <p className="fin-tip-line fin-tip-line--off">💡 {s.lampOff(label, done)}</p>;
    const left = Math.max(0, plan - done);
    return left ? <p className="fin-tip-line">💡 {s.lamp(label, done, plan, left)}</p> : <p className="fin-tip-line fin-tip-line--ok">✅ {s.lampDone(label, done, plan)}</p>;
  };
  async function saveGoal() {
    try { await api(`/sales/goal/${data.userId}`, { method: 'PUT', body: { enabled: true, trial: goal.trial === '' ? null : Number(goal.trial), sale: goal.sale === '' ? null : Number(goal.sale) } }); setErr(''); await onChanged?.(); } catch (e) { setErr(e.message); }
  }
  const lines = (list) => list.map((l, i) => <li key={i}><span>{l.student}{l.date ? ` · ${formatDay(l.date, lang)}` : ''} — {l.rate.unit === 'percent' ? s.percentOf(money(l.base, f.money), l.rate.value) : money(l.rate.value, f.money)}</span><b>{money(l.amount, f.money)}</b></li>);
  const c = sales.conversions;
  return (
    <div className="fin-sales" data-testid="sales-card">
      {sales.ruleMissing
        ? <div className="section__note" data-testid="sales-norule">{s.noRule}</div>
        : <div className="section__note" data-testid="sales-desc">{tr.sales.kpi.historyRow(sales.rule)}</div>}
      <div className="fin-stats table-cards-wrap">
        <div><span>{s.leads}</span><b data-testid="stat-leads">{sales.leadsGiven}</b></div>
        <div><span>{s.trialsSet}</span><b data-testid="stat-trials">{sales.trialsSet}</b></div>
        <div><span>{s.attended}</span><b data-testid="stat-attended">{sales.attended}</b></div>
        <div><span>{s.stayed}</span><b data-testid="stat-stayed">{sales.stayedCount}</b></div>
      </div>
      {c && <div className="fin-stats" data-testid="sales-conv"><div><span>{s.leadToTrial}</span><b>{String(c.leadToTrial).replace('.', ',')}%</b></div><div><span>{s.leadToSale}</span><b>{String(c.leadToSale).replace('.', ',')}%</b></div><div><span>{s.trialToSale}</span><b>{String(c.trialToSale).replace('.', ',')}%</b></div></div>}
      {chek(s.chekTrial, sales.chek?.trial)}{chek(s.chekSale, sales.chek?.sale)}
      {sales.today.goal.enabled ? <>{lamp(s.onWay, sales.today.onWay, sales.today.goal.trial)}{lamp(s.sales, sales.today.sales, sales.today.goal.sale)}</> : null}
      {manager && (
        <div className="fin-goal" data-testid="sales-goal">
          <span>{s.dailyPlan}</span>
          <label>{s.onWay}<input type="number" min="0" data-testid="goal-trial" value={goal.trial} onChange={(e) => setGoal({ ...goal, trial: e.target.value })} /></label>
          <label>{s.sales}<input type="number" min="0" data-testid="goal-sale" value={goal.sale} onChange={(e) => setGoal({ ...goal, sale: e.target.value })} /></label>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="goal-save" onClick={saveGoal}>{s.savePlan}</button>
          {err && <span className="login__error">{err}</span>}
        </div>
      )}
      {manager && !sales.ruleMissing && (sales.trialLines.length > 0 || sales.saleLines.length > 0 || sales.fixed > 0) && (
        <details className="fin-details" data-testid="sales-check">
          <summary><span>{s.check}</span><IconEye className="fin-eye fin-eye--open" /><IconEyeOff className="fin-eye fin-eye--closed" /></summary>
          <ul className="fin-paycheck">
            {sales.trialLines.length > 0 && <><li className="fin-paycheck__h"><span>{s.trialPay}</span><b>{money(sales.trialPay, f.money)}</b></li>{lines(sales.trialLines)}</>}
            {sales.saleLines.length > 0 && <><li className="fin-paycheck__h"><span>{s.salePay(sales.saleBasis)}</span><b>{money(sales.saleBonus, f.money)}</b></li>{lines(sales.saleLines)}</>}
            {sales.fixed > 0 && <li className="fin-paycheck__h"><span>{s.fixedPay}</span><b>{money(sales.fixed, f.money)}</b></li>}
            <li className="fin-paycheck__t"><span>{s.total}</span><b>{money(sales.total, f.money)}</b></li>
          </ul>
        </details>
      )}
      <LeadsPanel ctx={ctx} sellerId={data.userId} canAdd={manager || ctx.seller} onChanged={onChanged} />
    </div>
  );
}
