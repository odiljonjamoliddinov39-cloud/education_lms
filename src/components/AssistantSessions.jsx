import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { formatDay } from './DatePicker.jsx';

const PILL = { held: 'ok', missing: 'red', today: 'today', pending: '' };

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
  if (!sessions.length) return <p className="rmuted">{a.noSessions}</p>;
  return (
    <ul className="lk-att" data-testid="assistant-sessions">
      {sessions.map((s) => (
        <li key={s.id} className={s.status === 'missing' ? 'is-red' : ''} data-testid="asst-session" data-status={s.status} data-session-id={s.id}>
          <span><b>{formatDay(s.date, lang)}</b><small>{s.start}–{s.end}{showGroup ? ` · ${s.groupName}` : ''}</small></span>
          <span className={`lk-st ${PILL[s.status] ? `lk-st--${PILL[s.status]}` : ''}`}>{s.status === 'held' ? a.cameCount(s.present.length, s.students.length) : a.status[s.status]}</span>
          <span className="lk-actions">
            {s.date <= today && <button type="button" className={`rbtn ${s.status === 'held' ? '' : 'rprimary'}`} data-testid="asst-mark" onClick={() => (open === s.id ? setOpen(null) : start(s))}>{s.status === 'held' ? a.edit : a.mark}</button>}
          </span>
          {open === s.id && (
            <div className="lk-actions" style={{ display: 'grid' }} data-testid="asst-check">
              {s.students.map((x) => (
                <label key={x.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" data-testid="asst-present" checked={picked.has(x.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })} /><span>{x.name}</span></label>
              ))}
              {s.students.length === 0 && <p className="rmuted">{a.noStudents}</p>}
              <p className="rmuted">{a.declinedNote}</p>
              {error && <p className="report-error" data-testid="asst-error">{error}</p>}
              <div className="date-actions"><button type="button" className="rbtn" onClick={() => setOpen(null)}>{a.cancel}</button><button type="button" className="rbtn rprimary" data-testid="asst-save" disabled={busy} onClick={() => save(s)}>{a.save}</button></div>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
