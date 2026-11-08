import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import { IconPlus, IconTrash, IconEdit } from './icons.jsx';

const DAY_CODES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const TIME_OPTIONS = Array.from({ length: (24 - 5) * 4 }, (_, i) => fromMin(5 * 60 + i * 15));
let counter = 0;
const newKey = () => `row-${++counter}`;

function Switch({ on, onChange, label, testid }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} data-testid={testid} className="sched-switch" data-on={on} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

function DayToggles({ value, onChange, labels, testid }) {
  return (
    <div className="sched-daytoggles">
      {DAY_CODES.map((d, i) => (
        <div key={d} className="sched-daytoggle">
          <span>{labels[i]}</span>
          <Switch on={value.includes(d)} label={labels[i]} testid={`${testid}-${d}`} onChange={(on) => onChange(on ? [...value, d] : value.filter((x) => x !== d))} />
        </div>
      ))}
    </div>
  );
}

export default function ScheduleEditor({ mode, data, onClose, onSaved }) {
  const { tr } = useLanguage();
  const k = tr.schedule;
  const e = k.editor;
  const [days, setDays] = useState(data.config.days);
  const [rows, setRows] = useState(() => data.config.rows.map((r) => ({ key: newKey(), ...r })));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [blockers, setBlockers] = useState([]);
  const [saved, setSaved] = useState(false);
  const [panel, setPanel] = useState(null);
  const [daysPop, setDaysPop] = useState(false);
  const [newPop, setNewPop] = useState(false);
  const [newDays, setNewDays] = useState(['Mon', 'Wed', 'Fri']);
  const [editKey, setEditKey] = useState(null);
  // A ref, not state: a quick drag must not wait for a re-render.
  const dragFrom = useRef(null);

  const columns = useMemo(() => DAY_CODES.filter((d) => days.includes(d)), [days]);
  const change = (fn) => { fn(); setDirty(true); setSaved(false); };
  const editing = rows.find((r) => r.key === editKey);


  function toggleDay(day, on) {
    change(() => {
      setDays((cur) => (on ? [...cur, day] : cur.filter((x) => x !== day)));
      // A day that is switched on applies to every row to begin with.
      if (on) setRows((cur) => cur.map((r) => (r.days.includes(day) ? r : { ...r, days: [...r.days, day] })));
    });
  }
  const patchRow = (key, patch) => change(() => setRows((cur) => cur.map((r) => (r.key === key ? { ...r, ...patch } : r))));
  const move = (from, to) => {
    if (to < 0 || to >= rows.length || from === to) return;
    change(() => setRows((cur) => { const next = [...cur]; const [x] = next.splice(from, 1); next.splice(to, 0, x); return next; }));
  };
  function addRow() {
    const last = rows[rows.length - 1];
    let start = last ? toMin(last.end) : 9 * 60;
    if (start + 90 > 23 * 60 + 59) start = 18 * 60 + 30;
    const row = { key: newKey(), start: fromMin(start), end: fromMin(start + 90), days: newDays.filter((d) => days.includes(d)) };
    change(() => setRows((cur) => [...cur, row]));
    setNewPop(false);
    setEditKey(row.key);
  }
  function removeRow(key) {
    if (!confirm(e.confirmDelete)) return;
    change(() => setRows((cur) => cur.filter((r) => r.key !== key)));
    setEditKey(null);
  }

  const invalid = rows.some((r) => toMin(r.start) >= toMin(r.end));
  async function save() {
    setSaving(true); setError(''); setBlockers([]);
    try {
      const res = await api('/schedule/config', { method: 'PUT', body: { mode, days, rows: rows.map((r) => ({ id: r.id, start: r.start, end: r.end, days: r.days })) } });
      onSaved(res);
      setRows(res.config.rows.map((r) => ({ key: newKey(), ...r })));
      setDays(res.config.days);
      setDirty(false); setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : k.errorGeneric);
      if (err instanceof ApiError && err.body?.blockers) setBlockers(err.body.blockers);
    } finally { setSaving(false); }
  }

  function close() {
    if (dirty && !confirm(e.unsaved)) return;
    onClose();
  }
  // Escape closes the editor too, but never silently drops unsaved changes.
  useEffect(() => {
    const onKey = (ev) => { if (ev.key === 'Escape' && !editKey && !daysPop && !newPop && !panel) close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, editKey, daysPop, newPop, panel]);

  const shiftAfter = (i) => rows[i - 1] && rows[i - 1].start < '13:00' && rows[i].start >= '13:00';
  const gridCols = `36px repeat(${Math.max(columns.length, 1)}, minmax(110px, 1fr))`;

  return (
    <div className="sched-editor" role="dialog" aria-label={e.title} data-testid="schedule-editor">
      <div className="sched-editor__bar">
        <div>
          <div className="sched__title">{e.title}</div>
          <div className="section__note">{e.for(k.modes[mode])}</div>
        </div>
        <span style={{ flex: 1 }} />
        {dirty && <span className="section__note">{e.unsaved}</span>}
        {saved && !dirty && <span className="section__note" style={{ color: 'var(--good)' }}>{e.saved}</span>}
        <button type="button" className="btn btn--ghost btn--sm" onClick={close}>{e.back}</button>
        <button type="button" className="btn btn--sm sched-edit" data-testid="editor-save" disabled={saving || !dirty || invalid} onClick={save}>{saving ? k.saving : k.save}</button>
      </div>

      <div className="sched-editor__body">
        <div className="sched-editor__top">
          <button type="button" className="btn btn--ghost btn--sm" data-testid="open-teachers" onClick={() => setPanel('teachers')}>{e.teachers} ›</button>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="open-rooms" onClick={() => setPanel('rooms')}>{e.rooms} ›</button>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="open-days" onClick={() => setDaysPop(true)}>{e.days} ›</button>
        </div>
        {error && (
          <div className="login__error" style={{ marginBottom: 10 }}>
            {error}
            {blockers.length > 0 && (
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {blockers.slice(0, 8).map((b, i) => <li key={i}>{b.groupName} · {k.daysFull[DAY_CODES.indexOf(b.day)]} {b.time}</li>)}
              </ul>
            )}
          </div>
        )}
        {invalid && <div className="login__error" style={{ marginBottom: 10 }}>{e.start} ≥ {e.end}</div>}
        <div className="section__note" style={{ marginBottom: 8 }}>{e.shiftLine}</div>

        <div className="sched__scroll">
          <div className="sched__grid sched__grid--edit" style={{ gridTemplateColumns: gridCols }}>
            <div />
            {columns.map((d) => <div key={d} className="sched__day">{k.daysFull[DAY_CODES.indexOf(d)]}</div>)}
            {rows.map((r, ri) => (
              <div key={r.key} className="sched-editrow" data-testid="edit-row" data-start={r.start}
                onDragOver={(ev) => { if (dragFrom.current !== null) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; } }}
                onDrop={(ev) => { ev.preventDefault(); if (dragFrom.current !== null) move(dragFrom.current, ri); dragFrom.current = null; }}
                style={{ display: 'contents' }}>
                {shiftAfter(ri) && <div className="sched__shiftline" data-testid="shift-line" />}
                <div className="sched__handle">
                  <span draggable title={e.drag} data-testid="drag-handle" onDragStart={(ev) => { dragFrom.current = ri; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(ri)); }} onDragEnd={() => { dragFrom.current = null; }} style={{ cursor: 'grab' }}>⋮⋮</span>
                  <span className="sched__arrows">
                    <button type="button" aria-label={e.up} title={e.up} disabled={ri === 0} data-testid="row-up" onClick={() => move(ri, ri - 1)}>▲</button>
                    <button type="button" aria-label={e.down} title={e.down} disabled={ri === rows.length - 1} data-testid="row-down" onClick={() => move(ri, ri + 1)}>▼</button>
                  </span>
                </div>
                {columns.map((d) => (
                  <div key={d} className={`sched__cell sched__cell--edit${r.days.includes(d) ? '' : ' sched__cell--off'}`}>
                    <button type="button" className="sched__cellbody" data-testid="edit-time" onClick={() => setEditKey(r.key)} title={e.editTime}>
                      <span className="sched__time"><b>{r.start}</b><b>{r.end}</b></span>
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="add-row" title={e.addRowHint} onClick={() => setNewPop(true)}><IconPlus /> [+]</button>
        </div>
      </div>

      {daysPop && (
        <Modal title={e.days} onClose={() => setDaysPop(false)}>
          <div className="panel-form">
            <div className="section__note">{e.daysHint}</div>
            <DayToggles value={days} labels={k.daysShort} testid="global-day" onChange={(next) => {
              const on = DAY_CODES.find((d) => next.includes(d) && !days.includes(d));
              const off = DAY_CODES.find((d) => !next.includes(d) && days.includes(d));
              if (on) toggleDay(on, true); else if (off && days.length > 1) toggleDay(off, false);
            }} />
          </div>
        </Modal>
      )}
      {newPop && (
        <Modal title={e.newRow} onClose={() => setNewPop(false)}>
          <div className="panel-form">
            <DayToggles value={newDays} labels={k.daysShort} testid="new-day" onChange={setNewDays} />
            <div className="panel-form__actions"><button type="button" className="btn btn--primary btn--sm" data-testid="new-row-add" onClick={addRow}>{e.add}</button></div>
          </div>
        </Modal>
      )}
      {editing && (
        <Modal title={e.editTime} onClose={() => setEditKey(null)}>
          <div className="panel-form">
            <div className="panel-form__grid">
              {['start', 'end'].map((f) => (
                <label key={f} className="field"><span>{e[f]}</span>
                  <select data-testid={`time-${f}`} value={editing[f]} onChange={(ev) => patchRow(editing.key, { [f]: ev.target.value })}>
                    {[...new Set([...TIME_OPTIONS, editing[f]])].sort().map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {toMin(editing.start) >= toMin(editing.end) && <div className="login__error">{e.start} ≥ {e.end}</div>}
            <div className="section__note">{e.daysOfRow}</div>
            <DayToggles value={editing.days} labels={k.daysShort} testid="row-day" onChange={(next) => patchRow(editing.key, { days: next })} />
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" data-testid="delete-row" onClick={() => removeRow(editing.key)}><IconTrash /> {e.delete}</button>
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditKey(null)}>{k.close}</button>
            </div>
          </div>
        </Modal>
      )}
      {panel === 'teachers' && <TeachersPanel onClose={() => setPanel(null)} />}
      {panel === 'rooms' && <RoomsPanel onClose={() => setPanel(null)} />}
    </div>
  );
}

function TeachersPanel({ onClose }) {
  const { tr } = useLanguage();
  const k = tr.schedule;
  const p = k.teachersPanel;
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const load = () => api('/schedule/teachers').then((r) => setItems(r.items)).catch((er) => setError(er.message));
  useEffect(() => { load(); }, []);
  async function set(t, teachingMode) {
    try { await api(`/schedule/teachers/${t.id}`, { method: 'PUT', body: { teachingMode } }); await load(); }
    catch (err) { setError(err instanceof ApiError ? err.message : k.errorGeneric); }
  }
  return (
    <Modal title={p.title} onClose={onClose} wide>
      <div className="panel-form">
        <div className="section__note">{p.hint}</div>
        {error && <div className="login__error">{error}</div>}
        {!items ? <div className="section__note">{k.loading}</div> : items.map((t) => (
          <div key={t.id} className="sched__unplacedrow" data-testid="teacher-row">
            <b style={{ minWidth: 140 }}>{t.name}</b>
            <span className="section__note">{p.groups(t.groups)}</span>
            <span style={{ flex: 1 }} />
            <div className="filters" style={{ marginBottom: 0 }}>
              {[['online', p.online], ['offline', p.offline], ['both', p.both]].map(([v, label]) => (
                <button key={v} type="button" className="filter" data-testid={`teacher-${v}`} data-active={t.teachingMode === v} onClick={() => set(t, t.teachingMode === v ? '' : v)}>{label}</button>
              ))}
            </div>
            {!t.teachingMode && <Tag scheme="warn">{p.none}</Tag>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

function RoomsPanel({ onClose }) {
  const { tr } = useLanguage();
  const k = tr.schedule;
  const p = k.roomsPanel;
  const [data, setData] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const load = () => api('/schedule/rooms').then(setData).catch((er) => setError(er.message));
  useEffect(() => { load(); }, []);
  async function add(n) {
    setError('');
    try { await api('/schedule/rooms', { method: 'POST', body: { name: n } }); setName(''); await load(); }
    catch (err) { setError(err instanceof ApiError ? err.message : k.errorGeneric); }
  }
  async function rename(r) {
    const next = prompt(p.name, r.name);
    if (!next || next === r.name) return;
    try { await api(`/schedule/rooms/${r.id}`, { method: 'PATCH', body: { name: next } }); await load(); }
    catch (err) { alert(err instanceof ApiError ? err.message : k.errorGeneric); }
  }
  async function remove(r) {
    if (!confirm(p.confirmDelete(r.name))) return;
    try { await api(`/schedule/rooms/${r.id}`, { method: 'DELETE' }); await load(); }
    catch (err) { alert(err instanceof ApiError ? err.message : k.errorGeneric); }
  }
  return (
    <Modal title={p.title} onClose={onClose}>
      <div className="panel-form">
        <div className="section__note">{p.hint}</div>
        <form onSubmit={(ev) => { ev.preventDefault(); if (name.trim()) add(name); }} style={{ display: 'flex', gap: 8 }}>
          <input value={name} maxLength={40} placeholder={p.name} data-testid="room-name" onChange={(ev) => setName(ev.target.value)} style={{ flex: 1 }} />
          <button type="submit" className="btn btn--primary btn--sm" data-testid="room-add"><IconPlus /> {p.add}</button>
        </form>
        {error && <div className="login__error">{error}</div>}
        {!data ? <div className="section__note">{k.loading}</div> : (
          <>
            {data.items.length === 0 && <div className="section__note">{p.none}</div>}
            {data.items.map((r) => (
              <div key={r.id} className="sched__unplacedrow" data-testid="room-row">
                <b>{r.name}</b><span className="section__note">{p.usedBy(r.usedBy)}</span><span style={{ flex: 1 }} />
                <button type="button" className="iconbtn" title={p.rename} onClick={() => rename(r)}><IconEdit /></button>
                <button type="button" className="iconbtn" title={tr.common.delete} onClick={() => remove(r)}><IconTrash /></button>
              </div>
            ))}
            {data.suggestions.length > 0 && (
              <>
                <div className="section__note" style={{ fontWeight: 700 }}>{p.suggest}</div>
                <div className="chip-row">
                  {data.suggestions.map((s) => <button key={s} type="button" className="filter" onClick={() => add(s)}>+ {s}</button>)}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
