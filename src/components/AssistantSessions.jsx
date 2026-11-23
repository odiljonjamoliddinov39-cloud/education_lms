import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from './Tag.jsx';
import { formatDay } from './DatePicker.jsx';

const SCHEME = { held: 'good', missing: 'bad', today: 'accent', pending: 'neutral' };

// The assistant's sessions: who came, marked by the assistant (or the teacher). Past days without marks are red.
export default function AssistantSessions({ sessions, showGroup = false, onMarked }) {
  const { tr, lang } = useLanguage();
  const a = tr.assistant;
  const [open, setOpen] = useState(null); // session id being marked
  const [picked, setPicked] = useState(new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const start = (s) => { setOpen(s.id); setPicked(new Set(s.present)); setError(''); };
  async function save(s) {
    setBusy(true); setError('');
    try { await api(`/groups/${s.groupId}/assistant-attendance/${encodeURIComponent(s.id)}`, { method: 'POST', body: { present: [...picked] } }); setOpen(null); await onMarked?.(); }
    catch (e) { setError(e instanceof ApiError ? e.message : tr.finance.errorGeneric); } finally { setBusy(false); }
  }
  if (!sessions.length) return <div className="section__note">{a.noSessions}</div>;
  return (
    <ul className="att-days" data-testid="assistant-sessions">
      {sessions.map((s) => (
        <li key={s.id} className="att-day" data-testid="asst-session" data-status={s.status} data-session-id={s.id}>
          <div className="att-day__head">
            <b>{formatDay(s.date, lang)}</b><span className="section__note">{s.start}–{s.end}</span>
            {showGroup && <span className="section__note">{s.groupName}</span>}
            <Tag scheme={SCHEME[s.status]} dot>{s.status === 'held' ? a.cameCount(s.present.length, s.students.length) : a.status[s.status]}</Tag>
          </div>
          {s.date <= today && (
            <div className="row-actions"><button type="button" className={`btn btn--sm ${s.status === 'held' ? 'btn--ghost' : 'btn--primary'}`} data-testid="asst-mark" onClick={() => (open === s.id ? setOpen(null) : start(s))}>{s.status === 'held' ? a.edit : a.mark}</button></div>
          )}
          {open === s.id && (
            <div className="att-move" data-testid="asst-check">
              {s.students.map((x) => (
                <label key={x.id} className="fin-access__row"><input type="checkbox" data-testid="asst-present" checked={picked.has(x.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })} /><span>{x.name}</span></label>
              ))}
              {s.students.length === 0 && <div className="section__note">{a.noStudents}</div>}
              <div className="section__note">{a.declinedNote}</div>
              {error && <div className="login__error" data-testid="asst-error">{error}</div>}
              <div className="panel-form__actions"><button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(null)}>{a.cancel}</button><button type="button" className="btn btn--primary btn--sm" data-testid="asst-save" disabled={busy} onClick={() => save(s)}>{a.save}</button></div>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
