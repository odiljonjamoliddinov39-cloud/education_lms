import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import Tag from './Tag.jsx';
import AssistantSessions from './AssistantSessions.jsx';
import { monthName, shiftMonth } from '../lib/money.js';

const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first; 0 is Sunday
const blankBlock = () => ({ days: [], start: '17:00', end: '18:00' });

// A group's assistant teacher: who, which days and hours, the sessions with attendance, and the students who left the assistant.
export default function AssistantModal({ group, canAssign, onClose, onChanged }) {
  const { tr, lang } = useLanguage();
  const a = tr.assistant;
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(null); // {staffId, since, blocks}
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState('');
  const load = useCallback(async (m = month) => {
    try {
      const d = await api(`/groups/${group.id}/assistant${m ? `?month=${m}` : ''}`);
      setData(d); setMonth(d.month); setError('');
      setForm((f) => f || { staffId: d.assistant?.staffId || '', since: d.assistant?.since || d.today, blocks: d.assistant?.blocks?.length ? d.assistant.blocks.map((b) => ({ ...b })) : [blankBlock()] });
    } catch (e) { setError(e.message); }
  }, [group.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(''); if (canAssign) api('/sales/context').then((c) => setUsers(c.users)).catch(() => {}); }, [load, canAssign]);
  const setBlock = (i, patch) => setForm((f) => ({ ...f, blocks: f.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const toggleDay = (i, d) => setBlock(i, { days: form.blocks[i].days.includes(d) ? form.blocks[i].days.filter((x) => x !== d) : [...form.blocks[i].days, d] });
  async function save() {
    setBusy(true); setError('');
    try { await api(`/groups/${group.id}/assistant`, { method: 'PUT', body: { staffId: form.staffId || null, since: form.since, blocks: form.blocks } }); setForm(null); await load(month); await onChanged?.(); }
    catch (e) { setError(e instanceof ApiError ? e.message : tr.finance.errorGeneric); } finally { setBusy(false); }
  }
  async function decline(st) {
    try { await api(`/students/${st.id}/assistant-decline`, { method: 'POST', body: { decline: !st.declined } }); await load(month); await onChanged?.(); } catch (e) { setError(e.message); }
  }
  const go = (n) => { setData(null); load(shiftMonth(month, n)); };
  return (
    <Modal title={a.title(group.name)} onClose={onClose} wide>
      <div className="panel-form" data-testid="assistant-modal">
        <div className="section__note">{a.hint}</div>
        {error && <div className="login__error" data-testid="assistant-error">{error}</div>}
        {!data && !error && <div className="section__note">{tr.finance.loading}</div>}
        {data && canAssign && form && (
          <div className="fin-part" data-testid="assistant-form">
            <label className="field"><span>{a.assistant}</span>
              <select data-testid="assistant-staff" value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })}><option value="">{a.none}</option>{users.filter((u) => !(group.teacherIds || []).includes(u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            {form.staffId && (
              <>
                <label className="field"><span>{a.since}</span><input type="date" data-testid="assistant-since" value={form.since} onChange={(e) => setForm({ ...form, since: e.target.value })} /></label>
                {form.blocks.map((b, i) => (
                  <div key={i} className="fin-tier" data-testid="assistant-block">
                    <div className="fin-chips">{WEEK.map((d) => <button key={d} type="button" className="filter" data-testid={`asst-day-${d}`} data-active={b.days.includes(d)} onClick={() => toggleDay(i, d)}>{a.days[d]}</button>)}</div>
                    <input type="time" data-testid="asst-start" value={b.start} onChange={(e) => setBlock(i, { start: e.target.value })} /><span>–</span><input type="time" data-testid="asst-end" value={b.end} onChange={(e) => setBlock(i, { end: e.target.value })} />
                    {form.blocks.length > 1 && <button type="button" className="btn btn--ghost btn--sm" aria-label={a.removeBlock} onClick={() => setForm({ ...form, blocks: form.blocks.filter((_, j) => j !== i) })}>✕</button>}
                  </div>
                ))}
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setForm({ ...form, blocks: [...form.blocks, blankBlock()] })}>{a.addBlock}</button>
                <div className="section__note">{a.notFromPackage}</div>
              </>
            )}
            <div className="panel-form__actions"><button type="button" className="btn btn--primary btn--sm" data-testid="assistant-save" disabled={busy} onClick={save}>{a.save}</button></div>
          </div>
        )}
        {data && (
          <>
            {data.assistant && <div className="att-day__head"><b data-testid="assistant-name">{data.assistant.name}</b><Tag scheme="accent">{a.sinceTag(data.assistant.since)}</Tag></div>}
            {!data.assistant && <div className="section__note" data-testid="assistant-none">{a.noAssistant}</div>}
            {data.assistant && (
              <>
                <div className="att-nav"><button type="button" className="btn btn--ghost btn--sm" aria-label={a.prev} onClick={() => go(-1)}>‹</button><b>{monthName(month, lang)} {month.slice(0, 4)}</b><button type="button" className="btn btn--ghost btn--sm" aria-label={a.next} onClick={() => go(1)}>›</button></div>
                <AssistantSessions sessions={data.sessions} onMarked={async () => { await load(month); await onChanged?.(); }} />
                <div className="section__title" style={{ marginTop: 8 }}>{a.students}</div>
                <ul className="att-students" data-testid="assistant-students">
                  {data.students.map((s) => (
                    <li key={s.id} data-testid="assistant-student" data-student-id={s.id}>
                      <span>{s.name}</span>
                      <span className="att-students__tags">{s.declined && <Tag scheme="bad">{a.declined}</Tag>}<button type="button" className="btn btn--ghost btn--sm" data-testid="assistant-decline" onClick={() => decline(s)}>{s.declined ? a.comeBack : a.decline}</button></span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
