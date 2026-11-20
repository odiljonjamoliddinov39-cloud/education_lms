import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import { monthName, shiftMonth, daysInMonth, mondayIndex } from '../lib/money.js';

// Which days of a month a group has lessons. The group's weekly days are marked
// automatically; people then remove the days off (holidays) or add extra days.
// Until someone saves a change the month simply follows the weekly days.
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
  const cap = cal?.cap || 12;
  const holidays = cal?.holidays || {};
  // A month always has its lessons: switching a day off brings in the next lesson day, and
  // adding a day replaces the month's last lesson once the month is full.
  // "Next" follows the pattern of the days picked now (the weekdays that repeat, e.g. Tue/Thu/Sat),
  // falling back to the group's weekly days, and continues after the last lesson of the month, so a
  // day taken off earlier never comes back by itself. Holidays are skipped.
  const wday = (x) => new Date(`${x}T00:00:00Z`).getUTCDay();
  const nextLessonDay = (before, removedDay, after) => {
    const seen = {};
    for (const x of before) seen[wday(x)] = (seen[wday(x)] || 0) + 1;
    let pattern = new Set(Object.keys(seen).filter((w) => seen[w] >= 2).map(Number));
    if (!pattern.size) pattern = new Set(cal?.scheduleDays || []);
    const last = [...after].sort().pop() || '';
    return dates.find((x) => x > last && x !== removedDay && !after.has(x) && pattern.has(wday(x)) && !holidays[x]);
  };
  const toggle = (d) => canEdit && setPicked((s) => {
    const n = new Set(s);
    if (n.has(d)) {
      n.delete(d);
      if (n.size < cap) {
        const next = nextLessonDay(s, d, n);
        if (next) n.add(next);
      }
    } else {
      if (n.size >= cap) { const last = [...n].sort().pop(); n.delete(last); }
      n.add(d);
    }
    return n;
  });
  // The group's usual teaching days in this month, to show which ones were removed.
  const usual = new Set(cal?.usualDays || []);
  const removed = [...usual].filter((d) => !picked.has(d));
  const extra = [...picked].filter((d) => !usual.has(d) && !(cal?.candidateDays || []).includes(d));
  const dayNames = cal ? [...new Set(cal.scheduleDays.map((d) => (d + 6) % 7))].sort().map((i) => k.weekdays[i]).join(' · ') : '';
  const fromSchedule = () => cal && setPicked(new Set(cal.usualDays));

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
        {cal && (
          <div className="section__note" data-testid="cal-groupdays" style={{ color: 'var(--ink)' }}>
            {cal.scheduleDays.length ? <><b>{k.groupDays}:</b> {dayNames}. {k.autoHint}</> : k.noGroupDays}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>{monthName(month, lang)} {month.slice(0, 4)}</b>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="next month" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, textAlign: 'center' }}>
          {k.weekdays.map((w) => <div key={w} className="section__note" style={{ fontWeight: 700 }}>{w}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={`g${i}`} />)}
          {dates.map((d) => (
            <button key={d} type="button" className="filter" data-active={picked.has(d)} data-removed={usual.has(d) && !picked.has(d)} data-day={d} data-holiday={Boolean(holidays[d])} title={holidays[d] ? `${holidays[d]} — ${k.holiday}` : usual.has(d) && !picked.has(d) ? k.removedTip : undefined} disabled={!canEdit} onClick={() => toggle(d)} style={{ padding: '8px 0', borderRadius: 10 }}>
              {Number(d.slice(8))}
            </button>
          ))}
        </div>
        {Object.keys(holidays).length > 0 && (
          <div className="section__note" data-testid="cal-holidays">{k.holidaysThisMonth}: {Object.entries(holidays).map(([d, n]) => `${Number(d.slice(8))} — ${n}`).join(' · ')}</div>
        )}
        <div className="section__note" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b>{k.count(picked.size)}</b>
          {picked.size >= cap && <span data-testid="cal-cap">{k.capReached(cap)}</span>}
          {removed.length > 0 && <span data-testid="cal-removed">{k.removedCount(removed.length)}</span>}
          {extra.length > 0 && cal?.scheduleDays.length > 0 && <span data-testid="cal-extra">{k.extraCount(extra.length)}</span>}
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
