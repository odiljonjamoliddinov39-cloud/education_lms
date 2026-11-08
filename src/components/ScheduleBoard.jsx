import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import ScheduleEditor from './ScheduleEditor.jsx';
import { IconPlus, IconX } from './icons.jsx';

export const DAY_CODES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TINTS = ['#12a17a', '#2f6fe0', '#8a4fd6', '#e08a2f', '#d6457a', '#3b8ea5'];
const tintOf = (id = '') => TINTS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % TINTS.length, 0)];
export const initialOf = (name = '?') => (name.trim()[0] || '?').toUpperCase();

function Avatar({ person }) {
  return (
    <span className="sched-av" title={person.name} style={{ background: person.id ? tintOf(person.id) : 'var(--muted)' }}>
      {person.id ? initialOf(person.name) : '?'}
    </span>
  );
}

// Teachers of one cell as circles. Up to three show their own initial; more
// are merged into a stack with the total count on a dark circle.
function Avatars({ lessons }) {
  const seen = new Map();
  let nobody = false;
  for (const l of lessons) {
    if (!l.teachers.length) nobody = true;
    for (const t of l.teachers) seen.set(t.id, t);
  }
  const people = [...seen.values()];
  if (nobody) people.push({ id: '', name: '?' });
  if (!people.length) return null;
  if (people.length <= 3) return <span className="sched-avs">{people.map((p, i) => <Avatar key={p.id || `n${i}`} person={p} />)}</span>;
  return (
    <span className="sched-avs sched-avs--stack">
      {people.slice(0, 3).map((p, i) => <Avatar key={p.id || `n${i}`} person={p} />)}
      <span className="sched-av sched-av--count">{people.length}</span>
    </span>
  );
}

// A popup next to a cell. It lives on <body> and is placed from the cell's
// on-screen rectangle, so it stays inside the screen (left/right columns,
// small phones) and is never clipped by the grid's own scrolling.
function FloatingPop({ anchor, width = 260, className = '', onDismiss, testid, children }) {
  // The popup follows its cell while the page scrolls or resizes.
  const [rect, setRect] = useState(() => anchor.getBoundingClientRect());
  useEffect(() => {
    const update = () => setRect(anchor.getBoundingClientRect());
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [anchor]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onDismiss(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onDismiss]);
  const style = useMemo(() => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const w = Math.min(width, W - 16);
    const left = Math.max(8, Math.min(rect.left, W - w - 8));
    const spaceBelow = H - rect.bottom;
    const above = spaceBelow < 230 && rect.top > spaceBelow;
    return above
      ? { left, width: w, bottom: H - rect.top + 8, maxHeight: Math.max(120, rect.top - 16) }
      : { left, width: w, top: rect.bottom + 8, maxHeight: Math.max(120, spaceBelow - 16) };
  }, [rect, width]);
  return createPortal(
    <div data-floating-pop className={`sched__pop ${className}`} style={{ position: 'fixed', overflowY: 'auto', ...style }} role="dialog" data-testid={testid}>{children}</div>,
    document.body,
  );
}

export default function ScheduleBoard({ canEdit }) {
  const { tr } = useLanguage();
  const k = tr.schedule;
  const [mode, setMode] = useState('offline');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [free, setFree] = useState(false);
  const [selected, setSelected] = useState(null); // { rowId, day, el }
  const [hint, setHint] = useState(null); // { key, el }
  const dismiss = useCallback(() => { setSelected(null); setHint(null); }, []);
  const [placing, setPlacing] = useState(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api(`/schedule?mode=${mode}`));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : k.errorGeneric);
    }
  }, [mode, k.errorGeneric]);

  useEffect(() => {
    setData(null);
    setSelected(null);
    load();
  }, [load]);
  // The dots depend on the time of day, so the board refreshes itself.
  useEffect(() => {
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  const config = data?.config;
  const days = config?.days || [];
  const idx = (d) => DAY_CODES.indexOf(d);

  async function unplace(lesson, rowId, day) {
    if (!confirm(k.confirmRemove(lesson.groupName))) return;
    try {
      await api('/schedule/unplace', { method: 'POST', body: { groupId: lesson.groupId, day, rowId } });
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : k.errorGeneric);
    }
  }

  async function addSuggestedRow(u) {
    if (!u.suggestion) return;
    try {
      // Keep the rows in time order: it goes before the first later row.
      const added = { start: u.suggestion.start, end: u.suggestion.end, days: u.days };
      const at = config.rows.findIndex((r) => r.start > added.start);
      const rows = at === -1 ? [...config.rows, added] : [...config.rows.slice(0, at), added, ...config.rows.slice(at)];
      const nextDays = [...new Set([...config.days, ...u.days])];
      setData(await api('/schedule/config', { method: 'PUT', body: { mode, days: nextDays, rows } }));
    } catch (err) {
      alert(err instanceof ApiError ? err.message : k.errorGeneric);
    }
  }

  const unplacedHere = (data?.unplaced || []).filter((u) => u.mode === mode);
  const shiftAfter = (i) => config.rows[i - 1] && config.rows[i - 1].start < '13:00' && config.rows[i].start >= '13:00';

  return (
    <div className="card sched" data-testid="schedule-board" style={{ marginBottom: 20 }}>
      <div className="sched__head">
        <span className="sched__title">{k.title}</span>
        <div className="filters" style={{ marginBottom: 0 }} role="tablist">
          {['online', 'offline'].map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} className="filter" data-testid={`sched-mode-${m}`} data-active={mode === m} onClick={() => setMode(m)}>{k.modes[m]}</button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        <button
          type="button" className="sched-toggle" data-testid="sched-free-toggle" aria-pressed={free} data-active={free}
          title={free ? k.freeViewOn : k.freeViewOff} onClick={() => { setFree(!free); dismiss(); }}
        >
          <span>{k.freeView}</span><span className="sched-toggle__tick">{free ? '✓' : ''}</span>
        </button>
        {canEdit && <button type="button" className="btn btn--sm sched-edit" data-testid="sched-edit" onClick={() => { dismiss(); setEditing(true); }}>{k.edit} »</button>}
      </div>

      {error && <div className="login__error" style={{ margin: 12 }}>{error}</div>}
      {!data ? (
        <div className="section__note" style={{ padding: 16 }}>{k.loading}</div>
      ) : (
        <>
          <div className="sched__scroll">
            <div className="sched__grid" style={{ gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(150px, 1fr))` }}>
              {days.map((d) => <div key={d} className="sched__day">{k.daysFull[idx(d)]}</div>)}
              {config.rows.map((row, ri) => [shiftAfter(ri) ? <div key={`${row.id}-line`} className="sched__shiftline" data-testid="shift-line" /> : null, ...days.map((day) => {
                const cell = data.cells[row.id]?.[day];
                const key = `${row.id}:${day}`;
                const cls = 'sched__cell';
                if (!cell) return <div key={key} className={`${cls} sched__cell--off`} aria-hidden="true" />;
                const open = selected && selected.rowId === row.id && selected.day === day;
                const dot = cell.attendance;
                return (
                  <div key={key} className={cls} data-selected={open} data-testid={`cell-${row.start}-${day}`} style={{ position: 'relative' }}>
                    <div
                      className="sched__cellbody" role="button" tabIndex={0}
                      onClick={(e) => { const el = e.currentTarget.closest('.sched__cell'); setSelected(open ? null : { rowId: row.id, day, el }); setHint(null); }}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const el = e.currentTarget.closest('.sched__cell'); setSelected(open ? null : { rowId: row.id, day, el }); setHint(null); } }}
                    >
                      <span className="sched__time"><b>{row.start}</b><b>{row.end}</b></span>
                      {free ? (
                        <span className="sched__free" data-testid="free-lines">
                          <span>{k.freeTeachersLine(cell.freeTeachers)}</span>
                          {cell.freeRooms !== null && <span>{k.freeRoomsLine(cell.freeRooms)}</span>}
                        </span>
                      ) : (
                        <>
                          <Avatars lessons={cell.lessons} />
                          {dot.state === 'live' && <span className="sched__dot sched__dot--live" title={k.dot.live} />}
                          {dot.state === 'overdue' && <span className="sched__dot sched__dot--bad" title={k.dot.overdue(dot.missing)}>{dot.missing}</span>}
                          <button
                            type="button" className="sched__counts" data-testid="counts"
                            onClick={(e) => { e.stopPropagation(); const el = e.currentTarget.closest('.sched__cell'); setHint(hint?.key === key ? null : { key, el }); setSelected(null); }}
                          >
                            {cell.freeRooms !== null && <span>[{cell.freeRooms}]</span>} <span>{`{${cell.freeTeachers}}`}</span>
                          </button>
                        </>
                      )}
                    </div>
                    {hint?.key === key && (
                      <FloatingPop anchor={hint.el} width={230} className="sched__pop--small" testid="counts-hint" onDismiss={dismiss}>
                        {cell.freeRooms !== null && <div>{k.freeRoomsHint(cell.freeRooms)}</div>}
                        <div>{k.freeTeachersHint(cell.freeTeachers)}</div>
                      </FloatingPop>
                    )}
                    {open && (
                      <FloatingPop anchor={selected.el} width={290} testid="cell-pop" onDismiss={dismiss}>
                        {cell.lessons.length === 0 && <div className="section__note">—</div>}
                        {cell.lessons.map((l) => (
                          <div key={l.groupId} className="sched__lesson">
                            {l.teachers.length ? <Avatar person={l.teachers[0]} /> : <Avatar person={{ id: '', name: '?' }} />}
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="sched__lessontitle">{l.teachers.length ? l.teachers.map((t) => t.name).join(', ') : k.noTeacher}</div>
                              <div className="section__note">{l.groupName}{l.room ? ` · ${l.room}` : ''}</div>
                            </div>
                            {canEdit && <button type="button" className="iconbtn" title={k.remove} onClick={() => unplace(l, row.id, day)}><IconX /></button>}
                          </div>
                        ))}
                        {canEdit && (
                          <button type="button" className="sched__place" data-testid="place-button" onClick={() => setPlacing({ rowId: row.id, day, row })}>
                            <IconPlus /> {k.place.replace(/^\+\s*/, '')}
                          </button>
                        )}
                      </FloatingPop>
                    )}
                  </div>
                );
              })])}
            </div>
          </div>

          {(data.warnings.groupsWithoutTeacher > 0 || data.warnings.teachersWithoutStatus > 0 || data.notPlacedGroups > 0) && (
            <div className="sched__notes">
              {data.notPlacedGroups > 0 && <div className="section__note">{k.notPlacedGroups(data.notPlacedGroups)}</div>}
              {data.warnings.groupsWithoutTeacher > 0 && <div className="section__note">⚠ {k.warnNoTeacher(data.warnings.groupsWithoutTeacher)}</div>}
              {data.warnings.teachersWithoutStatus > 0 && <div className="section__note">⚠ {k.warnNoStatus(data.warnings.teachersWithoutStatus)}</div>}
            </div>
          )}

          {unplacedHere.length > 0 && (
            <details className="sched__unplaced" data-testid="unplaced">
              <summary>{k.unplaced.title(unplacedHere.length)}</summary>
              <div className="section__note" style={{ margin: '6px 0' }}>{k.unplaced.hint}</div>
              {unplacedHere.map((u, i) => (
                <div key={`${u.groupId}-${i}`} className="sched__unplacedrow">
                  <b>{u.groupName}</b>
                  <span className="mono">{u.time || '—'}</span>
                  <span className="section__note">{k.unplaced.days}: {u.days.map((d) => k.daysShort[idx(d)]).join(', ')}</span>
                  <Tag scheme={u.reason === 'unreadable' ? 'bad' : 'warn'}>{u.reason === 'unreadable' ? k.unplaced.unreadable : k.unplaced.noRow}</Tag>
                  {canEdit && u.suggestion && (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => addSuggestedRow(u)}>{k.unplaced.addRow(`${u.suggestion.start}–${u.suggestion.end}`)}</button>
                  )}
                </div>
              ))}
            </details>
          )}
        </>
      )}

      {placing && <PlaceModal mode={mode} target={placing} rooms={data?.rooms || []} onClose={() => setPlacing(null)} onDone={async () => { setPlacing(null); setSelected(null); await load(); }} />}
      {editing && data && createPortal(<ScheduleEditor mode={mode} data={data} onClose={() => { setEditing(false); load(); }} onSaved={setData} />, document.body)}
    </div>
  );
}

function PlaceModal({ mode, target, rooms, onClose, onDone }) {
  const { tr } = useLanguage();
  const k = tr.schedule;
  const [items, setItems] = useState(null);
  const [groupId, setGroupId] = useState('');
  const [roomId, setRoomId] = useState(rooms[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflicts, setConflicts] = useState(null);
  const idx = DAY_CODES.indexOf(target.day);

  useEffect(() => {
    api(`/schedule/placeable?mode=${mode}&day=${target.day}&rowId=${target.rowId}`)
      .then((r) => setItems(r.items))
      .catch((e) => setError(e.message));
  }, [mode, target.day, target.rowId]);

  async function submit(force) {
    setBusy(true); setError('');
    try {
      await api('/schedule/place', { method: 'POST', body: { groupId, day: target.day, rowId: target.rowId, roomId: mode === 'offline' && rooms.length ? roomId : undefined, force: force || undefined } });
      await onDone();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
        setConflicts(err.body?.canForce ? err.body.conflicts : null);
      } else setError(err instanceof ApiError ? err.message : k.errorGeneric);
      setBusy(false);
    }
  }

  return (
    <Modal title={k.placeTitle} onClose={onClose}>
      <div className="panel-form">
        <div className="section__note"><b>{k.placeFor(k.daysFull[idx], `${target.row.start}–${target.row.end}`)}</b></div>
        {!items ? <div className="section__note">{k.loading}</div> : items.length === 0 ? <div className="section__note">{k.placeNone}</div> : (
          <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {items.map((g) => (
              <button key={g.id} type="button" className="btn btn--ghost btn--sm" data-testid="placeable-group" data-active={groupId === g.id}
                onClick={() => { setGroupId(g.id); setError(''); setConflicts(null); }}
                style={{ justifyContent: 'space-between', gap: 10, borderColor: groupId === g.id ? 'var(--accent)' : undefined }}>
                <span style={{ textAlign: 'left' }}>{g.name}{g.level ? ` · ${g.level}` : ''}{g.teachers.length ? ` — ${g.teachers.join(', ')}` : ''}</span>
                <span className="section__note">{g.lessonsPerWeek === 0 ? k.neverPlaced : k.lessonsPerWeek(g.lessonsPerWeek)}</span>
              </button>
            ))}
          </div>
        )}
        {mode === 'offline' && rooms.length > 0 && (
          <label className="field"><span>{k.room}</span>
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
        )}
        {error && <div className="login__error">{error}</div>}
        {conflicts && (
          <ul className="section__note" style={{ margin: 0, paddingLeft: 18 }}>
            {conflicts.map((c, i) => <li key={i}>{c.type === 'teacher' ? k.conflictTeacher(c.teacherName, c.groupName) : c.type === 'room' ? k.conflictRoom(c.room, c.groupName) : k.conflictGroup}</li>)}
          </ul>
        )}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{k.cancel}</button>
          {conflicts
            ? <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={() => submit(true)}>{k.placeConfirmAnyway}</button>
            : <button type="button" className="btn btn--primary btn--sm" data-testid="place-confirm" disabled={busy || !groupId} onClick={() => submit(false)}>{busy ? k.saving : k.placeTitle}</button>}
        </div>
      </div>
    </Modal>
  );
}
