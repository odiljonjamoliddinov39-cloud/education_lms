import { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { monthName, shiftMonth, daysInMonth, mondayIndex, thisDate } from '../../lib/money.js';
import { formatDay } from '../DatePicker.jsx';

// A date chosen from a small calendar that opens under the field (the first/last day of work).
export function EmploymentDate({ id, label, value, onChange }) {
  const { tr, lang } = useLanguage();
  const k = tr.finance.kpi.h;
  const [cal, setCal] = useState((value || thisDate()).slice(0, 7));
  const today = thisDate();
  const days = Array.from({ length: daysInMonth(cal) }, (_, i) => `${cal}-${String(i + 1).padStart(2, '0')}`);
  return (
    <div id={id} className="compact-field employment-date" data-testid={id}>
      <span className="employment-label">{label}</span>
      <details>
        <summary className="rinput" aria-label={label} data-testid={`${id}-summary`}>{value ? formatDay(value, lang) : k.pickDate}<span aria-hidden="true">▦</span></summary>
        <div className="employment-calendar">
          <div className="cal-head">
            <button type="button" className="rbtn" aria-label={k.prevMonth} onClick={() => setCal(shiftMonth(cal, -1))}>‹</button>
            <b>{monthName(cal, lang)} {cal.slice(0, 4)}</b>
            <button type="button" className="rbtn" aria-label={k.nextMonth} onClick={() => setCal(shiftMonth(cal, 1))}>›</button>
          </div>
          <div className="day-grid">
            {tr.payments.calendar.weekdays.map((w) => <small key={w}>{w}</small>)}
            {Array.from({ length: mondayIndex(`${cal}-01`) }, (_, i) => <span key={`g${i}`} />)}
            {days.map((d) => <button key={d} type="button" className={`cal-day ${d === value ? 'chosen' : ''}`} aria-pressed={d === value} aria-current={d === today ? 'date' : undefined} data-day={d} onClick={(e) => { onChange(d); e.currentTarget.closest('details').open = false; }}>{Number(d.slice(8))}</button>)}
          </div>
          <div className="date-actions">
            <button type="button" className="rbtn" onClick={(e) => { onChange(''); e.currentTarget.closest('details').open = false; }}>{k.clear}</button>
            <button type="button" className="rbtn" onClick={(e) => { onChange(today); e.currentTarget.closest('details').open = false; }}>{k.todayBtn}</button>
          </div>
        </div>
      </details>
    </div>
  );
}

// A drop-down with check boxes ("Hammasi" when everything is ticked).
export function MultiSelect({ items, value, onChange, testId }) {
  const { tr } = useLanguage();
  const k = tr.finance.kpi.h;
  const all = items.length > 0 && items.every((i) => value.includes(i.id));
  const names = items.filter((i) => value.includes(i.id)).map((i) => i.label);
  const text = all ? k.all : names.join(', ') || k.pick;
  return (
    <details className="kpi-multi" data-testid={testId}>
      <summary title={names.join(', ')}>{text}<span>⌄</span></summary>
      <div className="multi-options">
        <label className="multi-all"><input type="checkbox" checked={all} onChange={(e) => onChange(e.target.checked ? items.map((i) => i.id) : [])} /> {k.selectAll}</label>
        {items.map((i) => (
          <label key={i.id}><input type="checkbox" data-item={i.id} checked={value.includes(i.id)} onChange={(e) => onChange(e.target.checked ? [...value, i.id] : value.filter((x) => x !== i.id))} /> {i.label}</label>
        ))}
      </div>
    </details>
  );
}

// One rate row: "Foiz / Summa" + value, the tariffs and levels it covers, + and ×.
export function RuleRow({ rule, index, tariffs, levels, onChange, onAdd, onRemove, idPrefix }) {
  const { tr } = useLanguage();
  const k = tr.finance.kpi.h;
  const set = (p) => onChange(index, p);
  return (
    <div className="kpi-rule compact-rule" data-testid={`${idPrefix}-rule`}>
      <div>
        <label>{k.unitLabel}</label>
        <select className="rinput" aria-label={`${k.unitLabel} ${index + 1}`} data-testid={`${idPrefix}-unit`} value={rule.unit} onChange={(e) => set({ unit: e.target.value })}>
          <option value="percent">{k.percent}</option><option value="amount">{k.amount}</option>
        </select>
        <input className="rinput" type="number" min="0" max={rule.unit === 'percent' ? 100 : undefined} step={rule.unit === 'percent' ? '0.1' : '1'} aria-label={rule.unit === 'percent' ? k.percentAria : k.amountAria} data-testid={`${idPrefix}-value`} value={rule.unit === 'amount' ? rule.amount : rule.percent} onChange={(e) => set(rule.unit === 'amount' ? { amount: e.target.value } : { percent: e.target.value })} />
      </div>
      <div><label>{k.tariffs}</label><MultiSelect items={tariffs.map((t) => ({ id: t.id, label: t.name }))} value={rule.tariffs} onChange={(v) => set({ tariffs: v })} testId={`${idPrefix}-tariffs`} /></div>
      <div><label>{k.levels}</label><MultiSelect items={levels.map((l) => ({ id: l, label: l }))} value={rule.levels} onChange={(v) => set({ levels: v })} testId={`${idPrefix}-levels`} /></div>
      <button type="button" className="rbtn rule-plus" aria-label={k.addRule} data-testid={`${idPrefix}-add`} onClick={onAdd}>+</button>
      {onRemove && <button type="button" className="rule-remove" aria-label={k.remove} data-testid={`${idPrefix}-remove`} onClick={() => onRemove(index)}>×</button>}
    </div>
  );
}
