import { useState } from 'react';
import { api } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { money } from '../../lib/financeUtil.js';
import { formatDay } from '../DatePicker.jsx';
import LeadsPanel from './LeadsPanel.jsx';

const pct = (v) => `${String(v ?? 0).replace('.', ',')}%`;


const Eye = () => (
  <>
    <svg className="staff-eye-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></svg>
    <svg className="staff-eye-closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M9 6.5a10 10 0 0 1 3-.5c6 0 10 6 10 6a16 16 0 0 1-2.6 2.8M6 8a17 17 0 0 0-4 4s4 6 10 6a10 10 0 0 0 4-.8" /></svg>
  </>
);

// The vertical "rate by conversion" gauge: the steps from the highest at the top, the month's conversion as a marker on the track.
const ROW = 38;
function ConvGauge({ part, moneyUnit }) {
  const { tr } = useLanguage();
  const c = tr.sales.card.conv;
  const t = part.tiers; const n = t.length;
  const rate = (x) => (x.unit === 'percent' ? `${x.value}%` : money(x.value, moneyUnit));
  const i = Math.min(part.index, n - 1);
  const within = i < n - 1 ? Math.max(0, Math.min(1, (part.value - t[i].from) / (t[i + 1].from - t[i].from))) : 0;
  const frac = n > 1 ? Math.max(0, Math.min(1, (i + within) / (n - 1))) : 0;
  const desc = t.map((x, k) => ({ ...x, k })).reverse();
  return (
    <div className="lk-gauge" style={{ height: n * ROW }} data-testid="conv-gauge" aria-label={c.gauge}>
      <div className="lk-gauge__col lk-gauge__amounts">{desc.map((x) => <div key={x.k} style={{ height: ROW }} className={x.k === i ? 'on' : ''} data-testid="gauge-rate">{rate(x)}</div>)}</div>
      <div className="lk-gauge__mid" style={{ height: n * ROW }}>
        <div className="lk-gauge__track" style={{ top: ROW / 2, height: Math.max(0, (n - 1) * ROW) }}>
          <span className="lk-gauge__fill" style={{ height: `${frac * 100}%` }} />
          <span className="lk-gauge__thumb" style={{ bottom: `${frac * 100}%` }}><em data-testid="gauge-now">{pct(part.value)}</em></span>
        </div>
      </div>
      <div className="lk-gauge__col lk-gauge__pcts">{desc.map((x) => <div key={x.k} style={{ height: ROW }} className={x.k === i ? 'on' : ''}>{x.from}% ↑</div>)}</div>
    </div>
  );
}

// An operator's month, as in the report prototype: the pay cards, the daily goal, the conversion and the trial students.
export default function SalesCard({ data, sales, ctx, manager, onChanged }) {
  const { tr, lang } = useLanguage();
  const f = tr.finance; const s = tr.sales.card; const cv = s.conv;
  const isConv = sales.layout === 'conversion';
  const isAdmin = sales.role === 'admin';
  const [goal, setGoal] = useState({ trial: sales.today.goal.trial ?? '', sale: sales.today.goal.sale ?? '' });
  const [err, setErr] = useState('');
  const rate = (r) => (r.unit === 'percent' ? `${r.value}%` : money(r.value, f.money));
  const chek = (label, c) => (c ? <small className="lk-chek" data-testid="chek">{label}: <b>{rate(c.rate)}</b>{c.next ? ` · ${s.nextChek(rate(c.next.rate), c.next.left)}` : ` · ${s.topChek}`}</small> : null);
  const lamp = (label, done, plan) => {
    if (!plan) return <p className="lk-tip lk-tip--off">💡 {s.lampOff(label, done)}</p>;
    const left = Math.max(0, plan - done);
    return left ? <p className="lk-tip">💡 {s.lamp(label, done, plan, left)}</p> : <p className="lk-tip lk-tip--ok">✅ {s.lampDone(label, done, plan)}</p>;
  };
  async function saveGoal() {
    try { await api(`/sales/goal/${data.userId}`, { method: 'PUT', body: { enabled: true, trial: goal.trial === '' ? null : Number(goal.trial), sale: goal.sale === '' ? null : Number(goal.sale) } }); setErr(''); await onChanged?.(); } catch (e) { setErr(e.message); }
  }
  const lines = (list) => list.map((l, i) => <li key={i}><span><b>{l.student}</b>{l.date ? <small> {formatDay(l.date, lang)}</small> : null} — {l.rate.unit === 'percent' ? s.percentOf(money(l.base, f.money), l.rate.value) : money(l.rate.value, f.money)}</span><span>{money(l.amount, f.money)}</span></li>);
  const c = sales.conversions;
  const cell = (label, value, sub, testid) => <div className="lk-metric"><span>{label}</span><b data-testid={testid}>{value}</b>{sub ? <small>{sub}</small> : null}</div>;
  const hasLines = sales.trialLines.length > 0 || sales.saleLines.length > 0 || sales.fixed > 0;
  return (
    <div className="lk-seller-card" data-testid="sales-card">
      <div className="lk-seller-head"><b>{isAdmin ? cv.adminTitle : s.cardTitle}</b></div>
      {sales.ruleMissing
        ? <p className="rmuted" data-testid="sales-norule">{isAdmin ? cv.adminNoRates : s.noRule}{manager ? ` ${cv.setRates}` : ''}</p>
        : !isConv && <p className="rmuted" data-testid="sales-desc">{tr.sales.kpi.historyRow(sales.rule)}</p>}
      {isAdmin && sales.trialAdmin && !sales.trialAdmin.online && !sales.trialAdmin.offline && <p className="lk-warn" data-testid="admin-not-assigned">{cv.adminNotAssigned}</p>}
      {isConv && sales.conv && (
        <div className="lk-conv-card" data-testid="conv-card">
          <div className="lk-conv-card__stats">
            <h4>{s.convTitle}</h4>
            {(sales.conv.parts[0]?.metric || (isAdmin ? 'trial' : 'qualified')) === 'trial' ? (
              <>
                <p><span>{cv.attended}</span> <b data-testid="conv-attended">{sales.conv.attended}</b></p>
                <p><span>{cv.paid}</span> <b data-testid="conv-sales">{sales.conv.sales}</b></p>
                <p><span>{cv.trialConv}</span> <b data-testid="conv-pct">{pct(sales.conv.trialPct)}</b></p>
              </>
            ) : (
              <>
                <p><span>{cv.leads}</span> <b data-testid="conv-leads">{sales.conv.leads}</b></p>
                <p><span>{cv.qualified}</span> <b data-testid="conv-qualified">{sales.conv.qualified}</b></p>
                <p><span>{cv.sales}</span> <b data-testid="conv-sales">{sales.conv.sales}</b></p>
                <p><span>{cv.overall}</span> <b data-testid="conv-overall">{pct(sales.conv.overallPct)}</b></p>
              </>
            )}
          </div>
          {sales.conv.parts[0] ? <ConvGauge part={sales.conv.parts[0]} moneyUnit={f.money} /> : <p className="rmuted lk-conv-card__empty" data-testid="conv-norates">{cv.gaugeEmpty}</p>}
        </div>
      )}
      {isConv && manager && (
        <div className="lk-conv-lists" data-testid="conv-lists">
          {['trial', 'sale'].map((k) => {
            const part = sales.conv?.parts.find((x) => x.part === k);
            const list = k === 'trial' ? sales.trialLines : sales.saleLines;
            if (!part && !list.some((l) => l.amount > 0)) return null;
            return (
              <details key={k} className="staff-student-details" data-testid={`conv-list-${k}`}>
                <summary><span>{k === 'trial' ? cv.paidTrial(list.length) : cv.paidSales(list.length)}{list.length > 0 ? ` · ${cv.studentsAmount(list.length, money(list.reduce((t, l) => t + l.amount, 0), f.money))}` : ''}</span><Eye /></summary>
                {list.length ? <ul className="lk-att">{lines(list)}</ul> : <div className="rempty">{cv.none}</div>}
              </details>
            );
          })}
          <details className="staff-student-details" data-testid="conv-list-missed">
            <summary><span>{cv.missed(sales.missed.length)}</span><Eye /></summary>
            {sales.missed.length ? <ul className="lk-att">{sales.missed.map((l, i) => <li key={i}><span><b>{l.student}</b>{l.date ? <small> {formatDay(l.date, lang)}</small> : null}</span></li>)}</ul> : <div className="rempty">{cv.none}</div>}
          </details>
        </div>
      )}
      {/* The pay cards: always on the count-based layout; on the conversion layout for whoever may not see the conversion itself (the operator on their own page). */}
      {(!isConv || (!sales.conv && !sales.ruleMissing)) && <div className="lk-checks" data-testid="sales-pay-cards">
        {(!isConv || !isAdmin) && <div className="lk-check-card"><span>{s.cTrial}</span><b>{sales.attended} · {money(sales.trialPay, f.money)}</b>{chek(s.chekTrial, sales.chek?.trial)}</div>}
        {(!isConv || isAdmin || sales.saleBonus > 0) && <div className="lk-check-card"><span>{isAdmin ? cv.paid : s.cSale}</span><b>{sales.stayedCount} · {money(sales.saleBonus, f.money)}</b>{chek(s.chekSale, sales.chek?.sale)}</div>}
        <div className="lk-check-card lk-check-card--total"><span>{s.cTotal}</span><b>{sales.ruleMissing ? '—' : money(sales.total, f.money)}</b><small>{sales.fixed ? `${s.withFixed} ${money(sales.fixed, f.money)}` : s.noFixed}</small></div>
      </div>}
      {!isAdmin && (sales.today.goal.enabled || manager) && (
        <div className="lk-goal" data-testid="sales-goal-box">
          <div className="lk-goal-head"><b>{sales.today.goal.enabled ? s.goalHead : s.reminder}</b>
            {manager && (
              <span className="lk-goal-in" data-testid="sales-goal">{s.dailyPlan}: {s.onWay} <input className="rinput" type="number" min="0" data-testid="goal-trial" value={goal.trial} onChange={(e) => setGoal({ ...goal, trial: e.target.value })} /> · {s.sales} <input className="rinput" type="number" min="0" data-testid="goal-sale" value={goal.sale} onChange={(e) => setGoal({ ...goal, sale: e.target.value })} />
                <button type="button" className="rbtn" data-testid="goal-save" onClick={saveGoal}>{s.savePlan}</button></span>
            )}
          </div>
          {err && <p className="lk-warn">{err}</p>}
          {sales.today.goal.enabled && <div className="lk-tips">{lamp(s.onWay, sales.today.onWay, sales.today.goal.trial)}{lamp(s.sales, sales.today.sales, sales.today.goal.sale)}</div>}
        </div>
      )}
      {!isConv && <h4>{s.convTitle}</h4>}
      {!isConv && <div className="lk-metrics">
        {cell(s.leads, sales.leadsGiven, '', 'stat-leads')}
        {cell(s.trialsSet, sales.trialsSet, '', 'stat-trials')}
        {cell(s.attended, sales.attended, c ? `${sales.leadsGiven} · ${pct(c.leadToTrial)}` : '', 'stat-attended')}
        {cell(s.stayed, sales.stayedCount, c ? `${sales.leadsGiven} · ${pct(c.leadToSale)}` : '', 'stat-stayed')}
        {c && <div className="lk-metric" data-testid="sales-conv"><span>{s.trialToSale}</span><b>{pct(c.trialToSale)}</b></div>}
      </div>}
      {!isConv && manager && !sales.ruleMissing && hasLines && (
        <details className="staff-student-details" data-testid="sales-check">
          <summary><span>{s.check}</span>
            <svg className="staff-eye-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></svg>
            <svg className="staff-eye-closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M9 6.5a10 10 0 0 1 3-.5c6 0 10 6 10 6a16 16 0 0 1-2.6 2.8M6 8a17 17 0 0 0-4 4s4 6 10 6a10 10 0 0 0 4-.8" /></svg></summary>
          {sales.trialLines.length > 0 && <><h4>{s.trialPay} · {money(sales.trialPay, f.money)}</h4><ul className="lk-att">{lines(sales.trialLines)}</ul></>}
          {sales.saleLines.length > 0 && <><h4>{s.salePay(sales.saleBasis)} · {money(sales.saleBonus, f.money)}</h4><ul className="lk-att">{lines(sales.saleLines)}</ul></>}
          {sales.fixed > 0 && <h4>{s.fixedPay} · {money(sales.fixed, f.money)}</h4>}
          <h4>{s.total} · {money(sales.total, f.money)}</h4>
        </details>
      )}
      <LeadsPanel ctx={ctx} sellerId={isAdmin ? null : data.userId} adminId={isAdmin ? data.userId : null} canAdd={!isAdmin && (manager || ctx.seller)} onChanged={onChanged} />
    </div>
  );
}
