import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import Switch from './Switch.jsx';
import DatePicker, { formatDay } from './DatePicker.jsx';
import { thisDate } from '../lib/money.js';

// Public holidays (days off) in Uzbekistan. Lessons are not held on them, and the
// group's next weekday takes the place of a skipped lesson. The fixed ones are built in;
// the Hayit dates move with the moon, so they are expected dates to check each year.
export default function HolidaysModal({ canEdit, onClose, onSaved }) {
  const { tr, lang } = useLanguage();
  const h = tr.holidays;
  const [year, setYear] = useState(Number(thisDate().slice(0, 4)));
  const [data, setData] = useState(null);
  const [overrides, setOverrides] = useState({});
  const [newDate, setNewDate] = useState('');
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null);
    api(`/payments/holidays?year=${year}`).then((r) => { if (live) { setData(r); setOverrides(r.overrides || {}); setDirty(false); setError(''); } })
      .catch((e) => live && setError(e instanceof ApiError ? e.message : h.errorGeneric));
    return () => { live = false; };
  }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  // The list as it would look with the unsaved edits.
  const rows = (() => {
    if (!data) return [];
    const map = new Map(data.items.map((i) => [i.date, i]));
    // start again from the built-in rows, then apply the local overrides
    const builtin = new Map([...map].filter(([, v]) => v.source === 'builtin').map(([d, v]) => [d, { ...v, off: true }]));
    const out = new Map(builtin);
    for (const [date, o] of Object.entries(overrides)) {
      if (!date.startsWith(`${year}-`)) continue;
      const base = builtin.get(date);
      out.set(date, { date, name: o.name || base?.name || '', source: base ? 'builtin' : 'custom', expected: base?.expected || false, off: o.off !== false });
    }
    return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
  })();

  const setOff = (row, off) => {
    setDirty(true);
    setOverrides((o) => {
      const n = { ...o };
      if (row.source === 'builtin') { if (off) delete n[row.date]; else n[row.date] = { name: row.name, off: false }; }
      else n[row.date] = { name: row.name, off };
      return n;
    });
  };
  const removeCustom = (row) => { setDirty(true); setOverrides((o) => { const n = { ...o }; delete n[row.date]; return n; }); };
  const add = () => {
    if (!newDate) return;
    setDirty(true);
    setOverrides((o) => ({ ...o, [newDate]: { name: newName.trim() || h.customName, off: true } }));
    if (Number(newDate.slice(0, 4)) !== year) setYear(Number(newDate.slice(0, 4)));
    setNewDate(''); setNewName('');
  };

  async function save() {
    setBusy(true); setError('');
    try {
      await api('/payments/holidays', { method: 'PUT', body: { year, overrides } });
      await onSaved?.(); onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : h.errorGeneric); setBusy(false);
    }
  }

  return (
    <Modal title={h.title} onClose={onClose}>
      <div className="panel-form" data-testid="holidays-modal">
        <div className="section__note">{h.hint}</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="previous year" onClick={() => setYear(year - 1)}>‹</button>
          <b data-testid="holiday-year">{year}</b>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="next year" onClick={() => setYear(year + 1)}>›</button>
        </div>
        {!data && !error && <div className="section__note">{h.loading}</div>}
        <div className="holiday-list">
          {rows.map((r) => (
            <div key={r.date} className="holiday-row" data-testid="holiday-row" data-off={r.off} data-date={r.date}>
              <div className="holiday-row__main">
                <div className="holiday-row__date mono">{formatDay(r.date, lang)}</div>
                <div className="holiday-row__name">{r.name}</div>
                <div className="holiday-row__tags">
                  {r.expected && <Tag scheme="warn">{h.expected}</Tag>}
                  {r.source === 'custom' && <Tag scheme="accent">{h.custom}</Tag>}
                </div>
              </div>
              <div className="holiday-row__ctl">
                {r.source === 'custom' && canEdit && <button type="button" className="btn btn--ghost btn--sm" data-testid="holiday-remove" onClick={() => removeCustom(r)}>{h.remove}</button>}
                <Switch checked={r.off} disabled={!canEdit} label={h.dayOff} testId="holiday-switch" onChange={(v) => setOff(r, v)} />
              </div>
            </div>
          ))}
          {data && rows.length === 0 && <div className="section__note">{h.none}</div>}
        </div>
        {canEdit && (
          <div className="holiday-add">
            <DatePicker testId="holiday-new-date" label={h.addDate} value={newDate} onChange={setNewDate} />
            <label className="field"><span>{h.addName}</span><input value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} placeholder={h.namePlaceholder} /></label>
            <button type="button" className="btn btn--ghost btn--sm" data-testid="holiday-add" disabled={!newDate} onClick={add}>{h.add}</button>
          </div>
        )}
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          {canEdit && <button type="button" className="btn btn--primary btn--sm" data-testid="holidays-save" disabled={busy || !dirty} onClick={save}>{busy ? h.saving : h.save}</button>}
        </div>
      </div>
    </Modal>
  );
}
