import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import DatePicker, { formatDay } from './DatePicker.jsx';
import { monthName, shiftMonth, weekdayShort } from '../lib/money.js';

const SCHEME = { held: 'good', missing: 'bad', today: 'accent', pending: 'neutral', moved: 'neutral' };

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
    <Modal title={a.title(group.name)} onClose={onClose}>
      <div className="panel-form" data-testid="attendance-modal">
        <div className="section__note">{a.hint}</div>
        <div className="att-nav">
          <button type="button" className="btn btn--ghost btn--sm" aria-label={a.prev} data-testid="att-prev" onClick={() => go(-1)} disabled={!data}>‹</button>
          <b data-testid="att-month">{month ? `${monthName(month, lang)} ${month.slice(0, 4)}` : ''}</b>
          <button type="button" className="btn btn--ghost btn--sm" aria-label={a.next} data-testid="att-next" onClick={() => go(1)} disabled={!data}>›</button>
        </div>
        {!data && !error && <div className="section__note">{a.loading}</div>}
        {error && <div className="login__error" data-testid="att-error">{error}</div>}
        {data && (
          <>
            {data.days.length === 0 && <div className="section__note">{a.noDays}</div>}
            <ul className="att-days">
              {data.days.map((d) => {
                const canAct = d.status === 'missing' || d.status === 'today';
                const canMove = d.status === 'missing' || d.status === 'today' || d.status === 'pending';
                return (
                  <li key={d.date} className="att-day" data-testid="att-day" data-date={d.date} data-status={d.status}>
                    <div className="att-day__head">
                      <b>{formatDay(d.date, lang)}</b>
                      <span className="section__note">{weekdayShort(d.date, lang)}</span>
                      <Tag scheme={SCHEME[d.status]} dot>{a.status[d.status]}</Tag>
                      {d.movedTo && <span className="section__note">{a.movedTo(formatDay(d.movedTo, lang))}</span>}
                      {d.movedFrom && <span className="section__note">{a.movedFrom(formatDay(d.movedFrom, lang))}</span>}
                    </div>
                    {(canAct || canMove) && (
                      <div className="row-actions">
                        {canAct && <button type="button" className="btn btn--primary btn--sm" data-testid="att-mark" disabled={Boolean(busy)} onClick={() => mark(d.date)}>{busy === `mark-${d.date}` ? a.marking : a.mark}</button>}
                        {canMove && <button type="button" className="btn btn--ghost btn--sm" data-testid="att-move" onClick={() => { setMoving(moving === d.date ? null : d.date); setTo(''); setError(''); }}>{a.move}</button>}
                      </div>
                    )}
                    {moving === d.date && (
                      <div className="att-move" data-testid="att-move-form">
                        <label className="field"><span>{a.moveTo}</span><input type="date" data-testid="att-move-date" min={data.today} value={to} onChange={(e) => setTo(e.target.value)} /></label>
                        <div className="section__note">{a.moveNote}</div>
                        <div className="panel-form__actions">
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMoving(null)}>{a.cancel}</button>
                          <button type="button" className="btn btn--primary btn--sm" data-testid="att-move-save" disabled={!to || Boolean(busy)} onClick={() => move(d.date)}>{a.moveSave}</button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {data.days.some((d) => d.status === 'missing') && <div className="section__note">{a.markNote}</div>}
            <div className="section__title" style={{ marginTop: 8 }}>{a.students}</div>
            {data.students.length === 0 && <div className="section__note">{a.noStudents}</div>}
            <ul className="att-students" data-testid="att-students">
              {data.students.map((s) => (
                <li key={s.id}>
                  <span>{s.name}</span>
                  <span className="att-students__tags">
                    {s.trial && <Tag scheme="accent">{a.trial}</Tag>}
                    {s.onBreak && <Tag scheme="neutral">{a.onBreak}</Tag>}
                    {s.debt > 0 ? <Tag scheme="bad">{a.debt(s.debt)}</Tag> : s.remaining !== null && <Tag scheme={s.remaining <= 2 ? 'bad' : 'good'}>{a.left(s.remaining)}</Tag>}
                  </span>
                </li>
              ))}
            </ul>
            {data.moves.length > 0 && (
              <>
                <div className="section__title" style={{ marginTop: 8 }}>{a.moves}</div>
                <ul className="att-moves">{data.moves.map((m) => <li key={m.id} className="section__note">{formatDay(m.from, lang)} → {formatDay(m.to, lang)} · {m.by}</li>)}</ul>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
