import { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { monthName, daysInMonth, mondayIndex, thisDate, shiftMonth } from '../../lib/money.js';
import { periodFor, monthEnd } from '../../lib/financeUtil.js';
import { IconCalendar } from '../icons.jsx';

// "This month / Last month / Pick months / Calendar": a button that opens a small popover.
export default function PeriodPicker({ period, onChange }) {
  const { tr, lang } = useLanguage();
  const p = tr.finance.period;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('choices');
  const [year, setYear] = useState(Number(thisDate().slice(0, 4)));
  const [cal, setCal] = useState(thisDate().slice(0, 7));
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  const label = period.kind === 'current' ? p.current : period.kind === 'previous' ? p.previous : p.range(period.from, period.to);
  const reset = () => { setStart(''); setEnd(''); };
  const choose = (kind) => { onChange(periodFor(kind)); setOpen(false); };
  const pick = (d) => {
    if (!start || end) { setStart(d); setEnd(''); return; }
    if (d < start) { setEnd(start); setStart(d); } else setEnd(d);
  };
  const apply = () => {
    if (!start) return;
    if (mode === 'months') onChange({ kind: 'range', from: `${start}-01`, to: monthEnd(end || start) });
    else onChange({ kind: 'range', from: start, to: end || start });
    setOpen(false);
  };
  const inRange = (d) => start && end && d > start && d < end;

  return (
    <div className="fin-date" data-testid="period-picker">
      <button type="button" className="btn btn--ghost btn--sm" aria-expanded={open} aria-label={p.label} data-testid="period-button" onClick={() => { setOpen(!open); setMode('choices'); reset(); }}>
        {label} <IconCalendar />
      </button>
      {open && (
        <div className="fin-date__pop" role="dialog" aria-label={p.label}>
          {mode === 'choices' && (
            <div className="fin-date__choices">
              <button type="button" data-testid="period-current" onClick={() => choose('current')}>{p.current}</button>
              <button type="button" data-testid="period-previous" onClick={() => choose('previous')}>{p.previous}</button>
              <button type="button" data-testid="period-months" onClick={() => { setMode('months'); reset(); }}>{p.pickMonths}</button>
              <button type="button" data-testid="period-days" onClick={() => { setMode('days'); reset(); }}>{p.calendar}</button>
            </div>
          )}
          {mode === 'months' && (
            <>
              <div className="fin-date__nav">
                <button type="button" className="btn btn--ghost btn--sm" aria-label={p.prev} onClick={() => setYear(year - 1)}>‹</button>
                <b>{year}</b>
                <button type="button" className="btn btn--ghost btn--sm" aria-label={p.next} onClick={() => setYear(year + 1)}>›</button>
              </div>
              <div className="fin-date__months">
                {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).map((m) => (
                  <button key={m} type="button" className="filter" data-active={m === start || m === end} data-inrange={inRange(m)} data-month={m} onClick={() => pick(m)}>{monthName(m, lang)}</button>
                ))}
              </div>
            </>
          )}
          {mode === 'days' && (
            <>
              <div className="fin-date__nav">
                <button type="button" className="btn btn--ghost btn--sm" aria-label={p.prev} onClick={() => setCal(shiftMonth(cal, -1))}>‹</button>
                <b>{monthName(cal, lang)} {cal.slice(0, 4)}</b>
                <button type="button" className="btn btn--ghost btn--sm" aria-label={p.next} onClick={() => setCal(shiftMonth(cal, 1))}>›</button>
              </div>
              <div className="fin-date__days">
                {tr.payments.calendar.weekdays.map((w) => <small key={w}>{w}</small>)}
                {Array.from({ length: mondayIndex(`${cal}-01`) }, (_, i) => <span key={`g${i}`} />)}
                {Array.from({ length: daysInMonth(cal) }, (_, i) => `${cal}-${String(i + 1).padStart(2, '0')}`).map((d) => (
                  <button key={d} type="button" className="filter" data-active={d === start || d === end} data-inrange={inRange(d)} data-day={d} onClick={() => pick(d)}>{Number(d.slice(8))}</button>
                ))}
              </div>
            </>
          )}
          {mode !== 'choices' && (
            <div className="fin-date__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(false)}>{p.cancel}</button>
              <button type="button" className="btn btn--primary btn--sm" data-testid="period-save" disabled={!start} onClick={apply}>{p.save}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
