import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import RModal from './finance/RModal.jsx';
import DatePicker, { formatDay } from './DatePicker.jsx';
import { monthName, shiftMonth, weekdayShort } from '../lib/money.js';

const PILL = { held: 'ok', missing: 'red', today: 'today', pending: '', moved: 'moved' };

// A group's lesson days for a month: which were taught, which were missed (red), which moved.
export default function AttendanceModal({ group, onClose, onChanged }) {
  const { tr, lang } = useLanguage();
  const a = tr.attendance;
  const [month, setMonth] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [moving, setMoving] = useState(null); // date being moved
  const [to, setTo] = useState('');

  const load = useCallback(async (m) => {
    try {
      const d = await api(`/groups/${group.id}/attendance${m ? `?month=${m}` : ''}`);
      setData(d); setMonth(d.month); setError('');
    } catch (e) { setError(e.message); }
  }, [group.id]);
  useEffect(() => { load(''); }, [load]);

  async function run(key, fn) {
    setBusy(key); setError('');
    try { await fn(); await load(month); await onChanged?.(); } catch (e) { setError(e instanceof ApiError ? e.message : a.errorGeneric); } finally { setBusy(''); }
  }
  const mark = (date) => run(`mark-${date}`, () => api(`/groups/${group.id}/attendance/${date}/mark`, { method: 'POST' }));
  const move = (date) => run(`move-${date}`, async () => { await api(`/groups/${group.id}/attendance/${date}/move`, { method: 'POST', body: { to } }); setMoving(null); setTo(''); });
  const go = (n) => { setData(null); load(shiftMonth(month, n)); };

  return (
    <RModal title={a.title(group.name)} onClose={onClose} className="kpi-modal">
      <div data-testid="attendance-modal">
        <p className="rmuted" style={{ marginTop: 0 }}>{a.hint}</p>
        <div className="att-nav">
          <button type="button" className="rbtn" aria-label={a.prev} data-testid="att-prev" onClick={() => go(-1)} disabled={!data}>‹</button>
          <b data-testid="att-month">{month ? `${monthName(month, lang)} ${month.slice(0, 4)}` : ''}</b>
          <button type="button" className="rbtn" aria-label={a.next} data-testid="att-next" onClick={() => go(1)} disabled={!data}>›</button>
        </div>
        {!data && !error && <p className="rmuted">{a.loading}</p>}
        {error && <p className="report-error" data-testid="att-error">{error}</p>}
        {data && (
          <>
            {data.days.length === 0 && <p className="rmuted">{a.noDays}</p>}
            <ul className="lk-att">
              {data.days.map((d) => {
                const canAct = d.status === 'missing' || d.status === 'today';
                const canMove = d.status === 'missing' || d.status === 'today' || d.status === 'pending';
                return (
                  <li key={d.date} className={d.status === 'missing' ? 'is-red' : ''} data-testid="att-day" data-date={d.date} data-status={d.status}>
                    <span><b>{formatDay(d.date, lang)}</b><small>{weekdayShort(d.date, lang)}{d.movedTo ? ` · ${a.movedTo(formatDay(d.movedTo, lang))}` : ''}{d.movedFrom ? ` · ${a.movedFrom(formatDay(d.movedFrom, lang))}` : ''}</small></span>
                    <span className={`lk-st ${PILL[d.status] ? `lk-st--${PILL[d.status]}` : ''}`}>{a.status[d.status]}</span>
                    <span className="lk-actions">
                      {canAct && <button type="button" className="rbtn rprimary" data-testid="att-mark" disabled={Boolean(busy)} onClick={() => mark(d.date)}>{busy === `mark-${d.date}` ? a.marking : a.mark}</button>}
                      {canMove && <button type="button" className="rbtn" data-testid="att-move" onClick={() => { setMoving(moving === d.date ? null : d.date); setTo(''); setError(''); }}>{a.move}</button>}
                    </span>
                    {moving === d.date && (
                      <div className="lk-actions" style={{ display: 'grid' }} data-testid="att-move-form">
                        <label className="compact-field"><label>{a.moveTo}</label><input className="rinput" type="date" data-testid="att-move-date" min={data.today} value={to} onChange={(e) => setTo(e.target.value)} /></label>
                        <p className="rmuted">{a.moveNote}</p>
                        <div className="date-actions">
                          <button type="button" className="rbtn" onClick={() => setMoving(null)}>{a.cancel}</button>
                          <button type="button" className="rbtn rprimary" data-testid="att-move-save" disabled={!to || Boolean(busy)} onClick={() => move(d.date)}>{a.moveSave}</button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {data.days.some((d) => d.status === 'missing') && <p className="rmuted">{a.markNote}</p>}
            <h4>{a.students}</h4>
            {data.students.length === 0 && <p className="rmuted">{a.noStudents}</p>}
            <ul className="lk-att lk-att--students" data-testid="att-students">
              {data.students.map((s) => (
                <li key={s.id}>
                  <span>{s.name}</span>
                  <span className={`lk-st ${s.debt > 0 || (s.remaining !== null && s.remaining <= 2) ? 'lk-st--red' : s.remaining !== null ? 'lk-st--ok' : ''}`}>
                    {s.trial ? a.trial : s.onBreak ? a.onBreak : s.debt > 0 ? a.debt(s.debt) : s.remaining !== null ? a.left(s.remaining) : ''}
                  </span>
                </li>
              ))}
            </ul>
            {data.moves.length > 0 && (
              <>
                <h4>{a.moves}</h4>
                <ul className="lk-att">{data.moves.map((m) => <li key={m.id}><small>{formatDay(m.from, lang)} → {formatDay(m.to, lang)} · {m.by}</small></li>)}</ul>
              </>
            )}
          </>
        )}
      </div>
    </RModal>
  );
}
