import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import Modal from '../Modal.jsx';
import RModal from './RModal.jsx';
import Tag from '../Tag.jsx';
import { money, initials } from '../../lib/financeUtil.js';
import { thisDate } from '../../lib/money.js';

// ---- "We usually pay": a monthly amount for a category (rent, in UZS or in USD at a rate)
export function RecurringModal({ category, kind = 'cat', current, onClose, onSaved }) {
  const { tr } = useLanguage();
  const f = tr.finance; const r = f.recurring;
  const [form, setForm] = useState({ amount: current?.amount ?? '', unit: current?.unit || 'UZS', rate: current?.rate || '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try { await api(`/finance/${kind === 'expense' ? 'expense-cats' : 'cats'}/${encodeURIComponent(category)}/recurring`, { method: 'PUT', body: { amount: Number(form.amount) || 0, unit: form.unit, rate: Number(form.rate) || 0 } }); await onSaved?.(); onClose(); }
    catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false); }
  }
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="rmodal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="rmodal">
      <div className="rmodal" role="dialog" aria-modal="true" aria-label={r.title(category)}>
        <h3>{r.title(category)}</h3>
        <form className="rform" onSubmit={submit} data-testid="recurring-form">
          <label>{r.amount}<input className="rinput" type="number" min="0" step="0.01" required data-testid="recurring-amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
          <label>{r.unit}<select className="rinput" data-testid="recurring-unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}><option value="UZS">{r.uzs}</option><option value="USD">{r.usd}</option></select></label>
          {form.unit === 'USD' && <label>{r.rate}<input className="rinput" type="number" min="1" step="any" data-testid="recurring-rate" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} /></label>}
          <p className="rmuted">{r.hint}</p>
          {error && <p className="report-error">{error}</p>}
          <div className="date-actions"><button type="button" className="rbtn" onClick={onClose}>{r.cancel}</button><button type="submit" className="rbtn rprimary" data-testid="recurring-save" disabled={busy}>{r.save}</button></div>
        </form>
      </div>
    </div>
  );
}

// ---- a name: a new category / expense, or editing one
export function NameModal({ title, initial = '', saveLabel, placeholder, onSubmit, onClose }) {
  const { tr } = useLanguage();
  const f = tr.finance; const n = f.name;
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); if (busy || !name.trim()) return; setBusy(true); setError('');
    try { await onSubmit(name.trim()); onClose(); } catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false); }
  }
  return (
    <RModal title={title} onClose={onClose}>
      <form onSubmit={submit} data-testid="name-form">
        <input className="rinput" required maxLength={40} data-testid="name-input" placeholder={placeholder || n.label} style={{ width: '100%' }} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        {error && <p className="report-error" data-testid="name-error">{error}</p>}
        <div className="date-actions"><button type="button" className="rbtn" onClick={onClose}>{n.cancel}</button><button type="submit" className="rbtn rprimary" data-testid="name-save" disabled={busy}>{saveLabel || n.save}</button></div>
      </form>
    </RModal>
  );
}

// ---- who sees the general report (only these people; at least one must stay)
export function AccessModal({ meId, onClose, onSaved }) {
  const { tr } = useLanguage();
  const f = tr.finance; const a = f.access;
  const [data, setData] = useState(null); const [ids, setIds] = useState([]); const [error, setError] = useState(''); const [warned, setWarned] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/finance/people-access').then((d) => { setData(d); setIds(d.reportAccess); }).catch((e) => setError(e.message)); }, []);
  const toggle = (id) => { setWarned(false); setError(''); setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])); };
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    if (ids.length === 0) { setError(a.minOne); return; }
    if (!ids.includes(meId) && !warned) { setWarned(true); setError(a.selfWarn); return; }
    setBusy(true); setError('');
    try { await api('/finance/people-access', { method: 'PUT', body: { ids } }); await onSaved?.(); onClose(); } catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false); }
  }
  return (
    <Modal title={a.title} onClose={onClose}>
      <form className="panel-form" onSubmit={submit} data-testid="access-form">
        <div className="section__note">{a.hint}</div>
        {!data && !error && <div className="section__note">{f.loading}</div>}
        <div className="fin-access">
          {data?.users.map((u) => (
            <label key={u.id} className="fin-access__row">
              <input type="checkbox" data-testid="access-check" data-user-id={u.id} checked={ids.includes(u.id)} onChange={() => toggle(u.id)} />
              <span className="fin-av">{initials(u.name)}</span>
              <span><b>{u.name}</b><small>{u.email}</small></span>
            </label>
          ))}
        </div>
        {error && <div className="login__error" data-testid="access-error">{error}</div>}
        <div className="panel-form__actions"><button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{a.cancel}</button><button type="submit" className="btn btn--primary btn--sm" data-testid="access-save" disabled={busy}>{a.save}</button></div>
      </form>
    </Modal>
  );
}

// ---- the money in each cash at the start of a day
export function OpeningModal({ current, startMonth, onClose, onSaved }) {
  const { tr } = useLanguage();
  const f = tr.finance; const o = f.opening;
  const [form, setForm] = useState({ date: current?.date || thisDate(), cash: current?.balances?.cash ?? '', card: current?.balances?.card ?? '', terminal: current?.balances?.terminal ?? '', startMonth: startMonth || '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try { await api('/finance/opening', { method: 'PUT', body: { date: form.date, balances: { cash: Number(form.cash), card: Number(form.card), terminal: Number(form.terminal) }, startMonth: form.startMonth } }); await onSaved?.(); onClose(); }
    catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false); }
  }
  return (
    <Modal title={o.title} onClose={onClose}>
      <form className="panel-form" onSubmit={submit} data-testid="opening-form">
        <div className="section__note">{o.hint}</div>
        <div className="panel-form__grid">
          <label className="field" style={{ gridColumn: 'span 2' }}><span>{o.date}</span><input type="date" max={thisDate()} required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          {['cash', 'card', 'terminal'].map((a) => <label key={a} className="field"><span>{f.accounts[a]} ({f.money})</span><input type="number" min="0" step="1" required data-testid={`opening-${a}`} value={form[a]} onChange={(e) => setForm({ ...form, [a]: e.target.value })} /></label>)}
          <label className="field"><span>{o.startMonth}</span><input type="month" value={form.startMonth} onChange={(e) => setForm({ ...form, startMonth: e.target.value })} /><span className="section__note">{o.startHint}</span></label>
        </div>
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions"><button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{o.cancel}</button><button type="submit" className="btn btn--primary btn--sm" data-testid="opening-save" disabled={busy}>{o.save}</button></div>
      </form>
    </Modal>
  );
}

// ---- a student's lesson and package history
export function StudentCardModal({ studentId, onClose }) {
  const { tr } = useLanguage();
  const f = tr.finance; const s = f.student;
  const [card, setCard] = useState(null); const [error, setError] = useState('');
  const load = () => api(`/finance/student/${studentId}`).then(setCard).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = card?.summary;
  const cur = sum?.currentPackage;
  const l = sum?.loyalty;
  async function toggleDecline() { try { await api(`/students/${studentId}/assistant-decline`, { method: 'POST', body: { decline: !card.assistant.declined } }); await load(); } catch (e) { setError(e.message); } }
  return (
    <RModal title={s.title} onClose={onClose}>
      <div data-testid="student-card">
        {!card && !error && <p className="rmuted">{f.loading}</p>}
        {error && <p className="report-error">{error}</p>}
        {card?.noLedger && <div className="lk-card"><b>{card.name}</b><p className="rmuted">{card.group} · {s.noLedger}</p></div>}
        {card && !card.noLedger && (
          <div className="lk-card">
            <div className="lk-card__head"><span className="rav">{initials(card.name)}</span><div><b>{card.name}</b><small>{card.group} · {card.teachers.join(', ') || '—'}</small></div>
              <span className="lk-stars" title={`${s.retention}: ${l.level} / 5`}>{'★'.repeat(l.level)}<span>{'★'.repeat(5 - l.level)}</span></span></div>
            <dl className="lk-facts">
              <div><dt>{s.level}</dt><dd>{card.level}</dd></div><div><dt>{s.tariff}</dt><dd>{card.tariff}</dd></div>
              <div><dt>{s.price(card.packageLessons || 12)}</dt><dd>{money(card.tariffPrice, f.money)}</dd></div><div><dt>{s.joined}</dt><dd>{card.joinedOn}</dd></div>
              <div><dt>{s.pauses}</dt><dd>{card.pauses.length ? card.pauses.map((p) => `${p.from} — ${p.to || '…'}`).join(', ') : s.none}</dd></div>
              <div><dt>{s.trial}</dt><dd>{card.trialUntil ? `${card.trialUntil} · ${s.free}` : s.none}</dd></div>
              <div><dt>{s.totalHeld}</dt><dd>{sum.lessonsHeld} · {sum.packagesBought} {s.packages}</dd></div>
            </dl>
            <div className="lk-status"><span>{s.currentPackage}</span><div>{cur ? <><b>{cur.lessons - cur.remaining} / {cur.lessons}</b> {s.taught} · <b>{sum.remainingLessons}</b> {s.lessonsLeft}</> : sum?.debtLessons ? s.onCredit(sum.debtLessons) : s.ended}</div></div>
            {card.assistant && (
              <div className="lk-status"><span>{tr.assistant.assistant}</span><div>{card.assistant.name}{card.assistant.declined ? <> · <span className="lk-warn">{tr.assistant.declined}</span></> : ''} <button type="button" className="lk-mini" data-testid="student-decline" onClick={toggleDecline}>{card.assistant.declined ? tr.assistant.comeBack : tr.assistant.decline}</button></div></div>
            )}
            <div className="lk-status"><span>{s.retention} · {l.level} / 5</span><div>{sum.teacherSince ? <>{s.monthWith(l.monthIndex, sum.teacherSince)}{l.level ? ` · ${s.bonus(l.bonusPercent)}` : ''}</> : s.noLessons}</div></div>
            <h4>{s.payTitle}</h4>
            <div className="lk-scroll">
              <table className="lk-table">
                <thead><tr><th>{s.pkg}</th><th>{s.paidOn}</th><th className="num">{s.sum}</th><th className="num">{s.oneLesson}</th><th className="num">{s.taught}</th></tr></thead>
                <tbody>{card.packages.map((p, i) => (
                  <tr key={p.id}><td>{i + 1}</td><td>{p.paidAt}</td><td className="num">{money(p.paidAmount, f.money)}</td><td className="num">{money(p.lessonPrice, f.money)}</td><td className="num">{p.remaining === 0 ? <span className="lk-ok">{s.done}</span> : `${p.used} / ${p.lessons}`}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <h4>{s.monthLessons(card.monthLessons.length)}</h4>
            <div className="lk-chips">{card.monthLessons.length ? card.monthLessons.map((e) => <span key={e.date} className={`lk-chip lk-chip--${e.kind === 'debt' ? 'debt' : e.kind === 'trial' ? 'trial' : 'paid'}`}>{e.date.slice(5)}</span>) : <span className="rmuted">{s.noMonth}</span>}</div>
          </div>
        )}
      </div>
    </RModal>
  );
}

// ---- import the academy's old KPI sheet
export function ImportModal({ onClose, onSaved }) {
  const { tr } = useLanguage();
  const f = tr.finance; const im = f.importer;
  const [file, setFile] = useState(null); const [preview, setPreview] = useState(null); const [lessonMode, setLessonMode] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function load(e) {
    setError(''); setPreview(null);
    const fl = e.target.files?.[0]; if (!fl) return;
    try { const data = JSON.parse(await fl.text()); setFile(data); setPreview(await api('/finance/import?preview=1', { method: 'POST', body: { data, lessonMode } })); }
    catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); }
  }
  async function apply() {
    if (!file || busy) return; setBusy(true); setError('');
    try { await api('/finance/import', { method: 'POST', body: { data: file, lessonMode } }); await onSaved?.(); onClose(); } catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false); }
  }
  return (
    <Modal title={im.title} onClose={onClose}>
      <div className="panel-form" data-testid="import-form">
        <div className="section__note">{im.hint}</div>
        <input type="file" accept=".json,application/json" data-testid="import-file" onChange={load} />
        <label className="fin-check"><input type="checkbox" checked={lessonMode} onChange={(e) => setLessonMode(e.target.checked)} /> {im.lessonMode}</label>
        {preview && <div className="section__note" data-testid="import-preview">{im.matched(preview.matched.length)} · {im.unmatched(preview.unmatched.length)}</div>}
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions"><button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{im.cancel}</button><button type="button" className="btn btn--primary btn--sm" data-testid="import-apply" disabled={!preview || busy} onClick={apply}>{im.apply}</button></div>
      </div>
    </Modal>
  );
}
