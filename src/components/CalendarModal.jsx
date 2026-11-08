import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import { monthName, shiftMonth, daysInMonth, mondayIndex } from '../lib/money.js';

// Mark which days of a month a group has lessons. Until someone marks a
// month by hand it simply follows the group's weekly schedule.
export default function CalendarModal({ group, month: startMonth, canEdit, onClose, onSaved }) {
  const { tr, lang } = useLanguage();
  const k = tr.payments.calendar;
  const [month, setMonth] = useState(startMonth);
  const [cal, setCal] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setCal(null);
    api(`/payments/groups/${group.id}/calendar?month=${month}`).then((c) => {
      if (!live) return;
      setCal(c); setPicked(new Set(c.days)); setError('');
    }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [group.id, month]);

  const total = daysInMonth(month);
  const dates = Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const lead = mondayIndex(dates[0]);
  const toggle = (d) => canEdit && setPicked((s) => { const n = new Set(s); n.has(d) ? n.delete(d) : n.add(d); return n; });
  const fromSchedule = () => cal && setPicked(new Set(dates.filter((d) => cal.scheduleDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay()))));

  async function save() {
    setBusy(true); setError('');
    try {
      await api(`/payments/groups/${group.id}/calendar`, { method: 'PUT', body: { month, days: [...picked] } });
      await onSaved?.(); onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tr.payments.errorGeneric); setBusy(false);
    }
  }
  async function reset() {
    setBusy(true); setError('');
    try {
      await api(`/payments/groups/${group.id}/calendar/${month}`, { method: 'DELETE' });
      await onSaved?.(); onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tr.payments.errorGeneric); setBusy(false);
    }
  }

  return (
    <Modal title={k.title(group.name)} onClose={onClose}>
      <div className="panel-form">
        <div className="section__note">{k.hint}</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>{monthName(month, lang)} {month.slice(0, 4)}</b>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="next month" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, textAlign: 'center' }}>
          {k.weekdays.map((w) => <div key={w} className="section__note" style={{ fontWeight: 700 }}>{w}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={`g${i}`} />)}
          {dates.map((d) => (
            <button key={d} type="button" className="filter" data-active={picked.has(d)} data-day={d} disabled={!canEdit} onClick={() => toggle(d)} style={{ padding: '8px 0', borderRadius: 10 }}>
              {Number(d.slice(8))}
            </button>
          ))}
        </div>
        <div className="section__note" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b>{k.count(picked.size)}</b>
          {cal && <Tag scheme={cal.source === 'marked' ? 'accent' : 'neutral'}>{cal.source === 'marked' ? k.marked : cal.source === 'schedule' ? k.fromSchedule : k.none}</Tag>}
        </div>
        {error && <div className="login__error">{error}</div>}
        {canEdit && (
          <div className="panel-form__actions" style={{ flexWrap: 'wrap' }}>
            {cal?.scheduleDays?.length > 0 && <button type="button" className="btn btn--ghost btn--sm" onClick={fromSchedule}>{k.fillSchedule}</button>}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPicked(new Set())}>{k.clear}</button>
            {cal?.source === 'marked' && cal.scheduleDays.length > 0 && <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={reset}>{k.useSchedule}</button>}
            <button type="button" className="btn btn--primary btn--sm" disabled={busy || !cal} onClick={save}>{busy ? k.saving : k.save}</button>
          </div>
        )}
      </div>
    </Modal>
  );
}
