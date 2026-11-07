import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import { IconAward, IconPlus, IconTrash, IconLink } from '../components/icons.jsx';
import { fmtMoney, thisDate } from '../lib/money.js';

function balanceCell(b, a) {
  if (!b) return null;
  if (b.status === 'undetermined') return <span className="section__note">{a.unknown}</span>;
  if (b.owed > 0) return <Tag scheme="bad">{a.owes(fmtMoney(b.owed, b.currency))}</Tag>;
  if (b.advance > 0) return <Tag scheme="accent">{a.advance(fmtMoney(b.advance, b.currency))}</Tag>;
  return <Tag scheme="good">{a.settled}</Tag>;
}

function CertificatesModal({ onClose, onChanged }) {
  const { tr } = useLanguage();
  const a = tr.archive;
  const certs = useApiList('/certificates');
  const students = useApiList('/students');
  const archived = useApiList('/archive?kind=students');
  const trialArchived = useApiList('/archive?kind=trial');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ studentId: '', title: '', issuedOn: thisDate(), note: '', fileUrl: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // A certificate can go to a current student or to one already archived
  // (someone who completed the course and then left).
  const everyone = [...students.items, ...archived.items, ...trialArchived.items].map((s) => ({ id: s.id, name: s.name }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('/certificates', { method: 'POST', body: form });
      setAdding(false); setForm({ studentId: '', title: '', issuedOn: thisDate(), note: '', fileUrl: '' });
      await certs.refresh(); onChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : a.errorGeneric);
    } finally { setBusy(false); }
  }
  async function remove(c) {
    if (!confirm(a.confirmDeleteCert(c.number))) return;
    try { await api(`/certificates/${c.id}`, { method: 'DELETE' }); await certs.refresh(); onChanged?.(); }
    catch (err) { alert(err instanceof ApiError ? err.message : a.errorGeneric); }
  }

  return (
    <Modal title={a.certTitle} onClose={onClose} wide>
      <div className="panel-form">
        {!adding && <div><button className="btn btn--primary btn--sm" onClick={() => setAdding(true)}><IconPlus /> {a.certAdd}</button></div>}
        {adding && (
          <form onSubmit={submit} className="panel-form" style={{ padding: 0 }}>
            <div className="panel-form__grid">
              <label className="field"><span>{a.certStudent}</span>
                <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} required>
                  <option value="">—</option>
                  {everyone.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="field"><span>{a.certDate}</span><input type="date" value={form.issuedOn} onChange={(e) => setForm({ ...form, issuedOn: e.target.value })} required /></label>
              <label className="field" style={{ gridColumn: 'span 2' }}><span>{a.certName}</span><input value={form.title} maxLength={120} placeholder={a.certNamePlaceholder} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
              <label className="field"><span>{a.certNote}</span><input value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
              <label className="field"><span>{a.certLink}</span><input type="url" value={form.fileUrl} onChange={(e) => setForm({ ...form, fileUrl: e.target.value })} /></label>
            </div>
            {error && <div className="login__error">{error}</div>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAdding(false)}>{tr.common.cancel}</button>
              <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? a.working : a.save}</button>
            </div>
          </form>
        )}
        <div className="table-wrap">
          <table>
            <thead><tr><th>{a.certNumber}</th><th>{a.certStudent}</th><th>{a.certName}</th><th>{a.certDate}</th><th></th></tr></thead>
            <tbody>
              {certs.loading ? <tr><td colSpan={5} style={{ color: 'var(--muted)' }}>{a.loading}</td></tr>
                : certs.items.length === 0 ? <tr><td colSpan={5} style={{ color: 'var(--muted)' }}>{a.certNone}</td></tr>
                : certs.items.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.number}</td>
                    <td className="who__name">{c.studentName}<div className="section__note">{c.groupName}</div></td>
                    <td>{c.title}{c.note && <div className="section__note">{c.note}</div>}</td>
                    <td className="date">{c.issuedOn}<div className="section__note">{c.issuedByName}</div></td>
                    <td><div className="row-actions">
                      {c.fileUrl && <a className="iconbtn" title={a.open} href={c.fileUrl} target="_blank" rel="noreferrer"><IconLink /></a>}
                      <button className="iconbtn" title={tr.common.delete} onClick={() => remove(c)}><IconTrash /></button>
                    </div></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

export default function Archive() {
  const { role } = useAuth();
  const { tr } = useLanguage();
  const a = tr.archive;
  const canEdit = Boolean(role?.permissions?.students);
  const [tab, setTab] = useState('students');
  const [showCerts, setShowCerts] = useState(false);
  const { items, loading, error, refresh } = useApiList(`/archive?kind=${tab}`);

  async function restore(s) {
    if (!confirm(a.confirmRestore(s.name))) return;
    try { await api(`/students/${s.id}/restore`, { method: 'POST' }); await refresh(); }
    catch (err) { alert(err instanceof ApiError ? err.message : a.errorGeneric); }
  }

  return (
    <div className="content">
      <div className="section__head">
        <div className="filters" style={{ marginBottom: 0 }} role="tablist" aria-label={a.title}>
          {['students', 'trial'].map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} className="filter" data-active={tab === k} onClick={() => setTab(k)}>{a.tabs[k]}</button>
          ))}
        </div>
        <button className="btn btn--ghost btn--sm" onClick={() => setShowCerts(true)}><IconAward /> {a.certificates}</button>
      </div>
      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{a.cols.student}</th><th>{a.cols.group}</th><th>{a.cols.left}</th><th>{a.cols.reason}</th>{items.some((s) => s.balance) && <th>{a.cols.balance}</th>}<th>{a.cols.certificates}</th><th></th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>{a.loading}</td></tr>
              : items.length === 0 ? <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>{a.empty[tab]}</td></tr>
              : items.map((s) => (
                <tr key={s.id}>
                  <td className="who__name">{s.name}</td>
                  <td>{s.groupName || '—'}</td>
                  <td className="date">{s.archivedAt || '—'}<div className="section__note">{s.archivedByName}</div></td>
                  <td>{a.reasons[s.archiveReason] || s.archiveReason}{s.archiveNote && <div className="section__note">{s.archiveNote}</div>}</td>
                  {items.some((x) => x.balance) && <td>{balanceCell(s.balance, a)}</td>}
                  <td className="mono">{s.certificates || '—'}</td>
                  <td>{canEdit && <button className="btn btn--ghost btn--sm" onClick={() => restore(s)}>{a.restore}</button>}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {showCerts && <CertificatesModal onClose={() => setShowCerts(false)} onChanged={refresh} />}
    </div>
  );
}
