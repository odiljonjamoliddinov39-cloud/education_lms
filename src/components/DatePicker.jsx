import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconCalendar } from './icons.jsx';
import { monthName, shiftMonth, daysInMonth, mondayIndex, thisDate } from '../lib/money.js';

export function formatDay(iso, lang) {
  if (!iso) return '';
  return `${Number(iso.slice(8))} ${monthName(iso.slice(0, 7), lang)} ${iso.slice(0, 4)}`;
}

// A date field that opens a month calendar under itself (pick a day, Clear, Today).
// value is "YYYY-MM-DD" or "". Days before `min` (or after `max`) cannot be picked.
export default function DatePicker({ label, value, onChange, min, max, testId }) {
  const { tr, lang } = useLanguage();
  const k = tr.activity;
  const [open, setOpen] = useState(false);
  const today = thisDate();
  // Opens on the chosen day; with none yet, on today, or on the earliest allowed day if that is later.
  const startMonth = () => (value || (min && min > today ? min : today)).slice(0, 7);
  const [month, setMonth] = useState(startMonth);

  const dates = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const lead = mondayIndex(dates[0]);
  const pick = (d) => { onChange(d); setOpen(false); };

  return (
    <div className="field datepicker" data-testid={testId}>
      <span>{label}</span>
      <button type="button" className="datepicker__field" aria-expanded={open} onClick={() => { if (!open) setMonth(startMonth()); setOpen(!open); }}>
        <span style={{ color: value ? 'var(--ink)' : 'var(--muted)' }}>{value ? formatDay(value, lang) : k.pickDate}</span>
        <IconCalendar />
      </button>
      {open && (
        <div className="datepicker__panel" role="dialog" aria-label={label}>
          <div className="datepicker__nav">
            <button type="button" className="btn btn--ghost btn--sm" aria-label="previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
            <b>{monthName(month, lang)} {month.slice(0, 4)}</b>
            <button type="button" className="btn btn--ghost btn--sm" aria-label="next month" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
          </div>
          <div className="datepicker__grid">
            {tr.payments.calendar.weekdays.map((w) => <div key={w} className="section__note" style={{ fontWeight: 700 }}>{w}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={`g${i}`} />)}
            {dates.map((d) => (
              <button
                key={d}
                type="button"
                className="datepicker__day"
                data-day={d}
                data-selected={d === value}
                data-today={d === today}
                disabled={(Boolean(min) && d < min) || (Boolean(max) && d > max)}
                onClick={() => pick(d)}
              >
                {Number(d.slice(8))}
              </button>
            ))}
          </div>
          <div className="datepicker__actions">
            <button type="button" className="btn btn--ghost btn--sm" data-testid="dp-clear" onClick={() => pick('')}>{k.clear}</button>
            <button type="button" className="btn btn--ghost btn--sm" data-testid="dp-today" disabled={(Boolean(min) && today < min) || (Boolean(max) && today > max)} onClick={() => pick(today)}>{k.today}</button>
          </div>
        </div>
      )}
    </div>
  );
}
