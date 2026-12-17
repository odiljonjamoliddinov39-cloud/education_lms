import { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { money } from '../../lib/financeUtil.js';
import { weekdayShort } from '../../lib/money.js';

// Money received from students day by day for the chosen period: a bar for each day (split into cash, card and terminal), the
// total, the daily average and the best day, and the same days as a table.
export default function DailyIncome({ days, unit }) {
  const { tr, lang } = useLanguage();
  const d = tr.finance.daily;
  const a = tr.finance.accounts;
  const [table, setTable] = useState(false);
  if (!days) return null;
  const total = days.reduce((n, x) => n + x.total, 0);
  const payments = days.reduce((n, x) => n + x.count, 0);
  const active = days.filter((x) => x.total > 0).length;
  const best = days.reduce((m, x) => (x.total > (m?.total || 0) ? x : m), null);
  const max = Math.max(1, ...days.map((x) => x.total));
  const avg = days.length ? Math.round(total / days.length) : 0;
  const short = (iso) => iso.slice(5).replace('-', '.');
  const tip = (x) => `${x.date} · ${money(x.total, unit)}${x.count ? ` · ${d.paymentsN(x.count)}` : ''}`;
  return (
    <div className="rbox daily-income" data-testid="daily-income">
      <div className="rrow table-head"><span className="label">{d.title}</span></div>
      {days.length === 0 ? <div className="rempty" data-testid="daily-empty">{d.none}</div> : (
        <div className="daily-income__body">
          <div className="daily-income__stats">
            <div><small>{d.total}</small><b data-testid="daily-total">{money(total, unit)}</b></div>
            <div><small>{d.average}</small><b data-testid="daily-average">{money(avg, unit)}</b></div>
            <div><small>{d.best}</small><b data-testid="daily-best">{best ? money(best.total, unit) : '—'}</b>{best && <em>{best.date}</em>}</div>
            <div><small>{d.payments}</small><b data-testid="daily-count">{payments}</b><em>{d.activeDays(active, days.length)}</em></div>
          </div>
          <div className="daily-income__chart" data-testid="daily-chart" role="img" aria-label={d.title}>
            {days.map((x) => (
              <div key={x.date} className="daily-bar" data-testid="daily-bar" data-date={x.date} data-total={x.total} title={tip(x)}>
                <div className="daily-bar__col" style={{ height: `${Math.max(x.total ? 3 : 0, (x.total / max) * 100)}%` }}>
                  {['terminal', 'card', 'cash'].map((k) => (x[k] > 0 ? <i key={k} className={`daily-seg daily-seg--${k}`} style={{ flexGrow: x[k] }} /> : null))}
                </div>
                {(days.length <= 16 || x.date.endsWith('-01') || Number(x.date.slice(8)) % 5 === 0) && <span className="daily-bar__label">{days.length <= 16 ? short(x.date) : Number(x.date.slice(8))}</span>}
              </div>
            ))}
          </div>
          <div className="daily-income__legend">{['cash', 'card', 'terminal'].map((k) => <span key={k}><i className={`daily-seg daily-seg--${k}`} />{a[k]}</span>)}</div>
          <button type="button" className="rbtn daily-income__toggle" data-testid="daily-toggle" onClick={() => setTable(!table)}>{table ? d.hideTable : d.showTable}</button>
          {table && (
            <div className="daily-income__table" data-testid="daily-table">
              <div className="rrow table-head"><span className="label">{d.day}</span><span className="num">{d.payments}</span><span className="num">{a.cash}</span><span className="num">{a.card}</span><span className="num">{a.terminal}</span><span className="num">{d.total}</span></div>
              {[...days].reverse().map((x) => (
                <div key={x.date} className="rrow" data-testid="daily-row" data-date={x.date} data-empty={x.total === 0}>
                  <span className="label">{x.date} <small>{weekdayShort(x.date, lang)}</small></span>
                  <span className="num">{x.count || '—'}</span><span className="num">{x.cash ? money(x.cash) : '—'}</span><span className="num">{x.card ? money(x.card) : '—'}</span><span className="num">{x.terminal ? money(x.terminal) : '—'}</span><strong className="num">{x.total ? money(x.total) : '—'}</strong>
                </div>
              ))}
              <div className="rrow rshade"><strong className="label">{d.total}</strong><strong className="num">{payments}</strong><strong className="num">{money(days.reduce((n, x) => n + x.cash, 0))}</strong><strong className="num">{money(days.reduce((n, x) => n + x.card, 0))}</strong><strong className="num">{money(days.reduce((n, x) => n + x.terminal, 0))}</strong><strong className="num">{money(total)}</strong></div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
