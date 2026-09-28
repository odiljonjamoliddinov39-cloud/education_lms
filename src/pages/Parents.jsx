import { useMemo, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useWebphone } from '../telephony/WebphoneContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import { IconMessage, IconPhone, IconEdit, IconSend } from '../components/icons.jsx';

function ParentLoginRow({ student, lg, onDone }) {
  const linkedEmail = student.parentLoginEmail;
  const [email, setEmail] = useState(linkedEmail || student.parentEmail || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function create() {
    setError('');
    setBusy(true);
    setResult(null);
    try {
      const res = await api(`/students/${student.id}/parent-login`, { method: 'POST', body: { email } });
      setResult(res);
      await onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : lg.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setError('');
    setBusy(true);
    setResult(null);
    try {
      const res = await api(`/students/${student.id}/parent-login/reset`, { method: 'POST' });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : lg.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tg-role">
      <div className="tg-role__head">
        <span className="tg-role__label">{lg.parentRole}</span>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Tag scheme={linkedEmail ? 'good' : 'neutral'}>{linkedEmail ? lg.linked : lg.notLinked}</Tag>
          <Tag scheme={student.parentTelegramLinked ? 'good' : 'neutral'}>{student.parentTelegramLinked ? lg.telegramLinked : lg.telegramNotLinked}</Tag>
        </span>
      </div>
      {linkedEmail ? (
        <div className="section__note mono">{linkedEmail}</div>
      ) : (
        <label className="field">
          <span>{lg.emailLabel}</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={lg.emailPlaceholder} required />
        </label>
      )}
      {result?.alreadyLinked && <div className="section__note">{lg.alreadyLinkedNote}</div>}
      {result?.password && (
        <>
          <div className="code-hint mono">{result.email} — {result.password}</div>
          <div className="section__note">{lg.passwordHint}</div>
        </>
      )}
      {error && <div className="login__error">{error}</div>}
      <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={linkedEmail ? reset : create}>
        {busy ? (linkedEmail ? lg.resetting : lg.creating) : (linkedEmail ? lg.resetPassword : lg.createLogin)}
      </button>
    </div>
  );
}

function StudentLoginRow({ student, lg, onDone }) {
  const linkedEmail = student.studentEmail;
  const [email, setEmail] = useState(linkedEmail || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function submit() {
    setError('');
    setBusy(true);
    setResult(null);
    try {
      const res = await api(`/students/${student.id}/student-login`, { method: 'POST', body: { email } });
      setResult(res);
      await onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : lg.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tg-role">
      <div className="tg-role__head">
        <span className="tg-role__label">{lg.studentRole}</span>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Tag scheme={linkedEmail ? 'good' : 'neutral'}>{linkedEmail ? lg.linked : lg.notLinked}</Tag>
          <Tag scheme={student.studentTelegramLinked ? 'good' : 'neutral'}>{student.studentTelegramLinked ? lg.telegramLinked : lg.telegramNotLinked}</Tag>
        </span>
      </div>
      <label className="field">
        <span>{lg.emailLabel}</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={lg.emailPlaceholder} required />
      </label>
      {result?.password && (
        <>
          <div className="code-hint mono">{result.email} — {result.password}</div>
          <div className="section__note">{lg.passwordHint}</div>
        </>
      )}
      {error && <div className="login__error">{error}</div>}
      <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={submit}>
        {busy ? lg.creating : (linkedEmail ? lg.resetPassword : lg.createLogin)}
      </button>
    </div>
  );
}

function LoginPanel({ student, tr, onClose, onRefresh }) {
  const lg = tr.parents.login;
  return (
    <Modal title={`${lg.title} — ${student.name}`} onClose={onClose}>
      <div className="panel-form">
        <div className="section__note">{lg.subtitle}</div>
        <div className="panel-form__grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <ParentLoginRow student={student} lg={lg} onDone={onRefresh} />
          <StudentLoginRow student={student} lg={lg} onDone={onRefresh} />
        </div>
      </div>
    </Modal>
  );
}

function initialsFor(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}
function tintFor(id) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % 4;
  return hash + 1;
}

export default function Parents({ openConversation }) {
  const { role } = useAuth();
  const canMessage = Boolean(role?.permissions?.messages);
  const { t, tr } = useLanguage();
  const pa = tr.parents;
  const fl = tr.fields;
  const gr = tr.groups;
  const { items: students, loading, error, refresh } = useApiList('/students');
  const { items: groups } = useApiList('/groups');

  // Split the roster into one section per group (sorted by name), each
  // carrying that group's teacher(s), instead of one flat table — a
  // trailing "Unassigned" section catches any student whose group no
  // longer exists rather than silently dropping them.
  const groupedStudents = useMemo(() => {
    const byGroup = new Map();
    for (const s of students) {
      const key = groups.some((g) => g.id === s.groupId) ? s.groupId : '__unassigned';
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key).push(s);
    }
    const sections = groups
      .filter((g) => byGroup.has(g.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((g) => ({ id: g.id, name: g.name, level: g.level, teacherNames: g.teacherNames || [], rows: byGroup.get(g.id) }));
    if (byGroup.has('__unassigned')) {
      sections.push({ id: '__unassigned', name: pa.unassigned, level: '', teacherNames: null, rows: byGroup.get('__unassigned') });
    }
    return sections;
  }, [students, groups, pa.unassigned]);

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ parentName: '', parentRelation: '', parentPhone: '', parentEmail: '', lastContact: '' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loginPanelId, setLoginPanelId] = useState(null);
  const [messagingId, setMessagingId] = useState(null);
  const { startCall } = useWebphone();

  function onCall(s) {
    if (!s.parentPhone) return;
    startCall(s.parentPhone, s.parentName || s.name);
  }

  async function onMessage(s) {
    if (!s.parentLoginEmail || messagingId) return;
    setMessagingId(s.id);
    try {
      const { id } = await api(`/students/${s.id}/conversation`, { method: 'POST' });
      openConversation?.(id);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : pa.errorGeneric);
    } finally {
      setMessagingId(null);
    }
  }

  function startEdit(s) {
    setLoginPanelId(null);
    setEditingId(s.id);
    setForm({
      parentName: s.parentName || '', parentRelation: s.parentRelation || '',
      parentPhone: s.parentPhone || '', parentEmail: s.parentEmail || '', lastContact: s.lastContact || '',
    });
    setFormError('');
  }

  function toggleLoginPanel(s) {
    setEditingId(null);
    setLoginPanelId((current) => (current === s.id ? null : s.id));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api(`/students/${editingId}`, { method: 'PATCH', body: form });
      setEditingId(null);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : pa.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{pa.title}</span>
        <span className="section__note">{pa.subtitle}</span>
      </div>

      {editingId && (
        <Modal title={`${pa.editContact} — ${students.find((s) => s.id === editingId)?.name || ''}`} onClose={() => setEditingId(null)}>
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{fl.parentName}</span>
              <input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} required />
            </label>
            <label className="field">
              <span>{fl.relation}</span>
              <input value={form.parentRelation} onChange={(e) => setForm({ ...form, parentRelation: e.target.value })} placeholder={fl.relationPlaceholder} />
            </label>
            <label className="field">
              <span>{fl.parentPhone}</span>
              <input value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />
            </label>
            <label className="field">
              <span>{fl.parentEmail}</span>
              <input type="email" value={form.parentEmail} onChange={(e) => setForm({ ...form, parentEmail: e.target.value })} />
            </label>
            <label className="field">
              <span>{fl.lastContact}</span>
              <input value={form.lastContact} onChange={(e) => setForm({ ...form, lastContact: e.target.value })} placeholder={fl.lastContactPlaceholder} />
            </label>
          </div>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingId(null)}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? t('common.saving') : pa.saveContact}</button>
          </div>
        </form>
        </Modal>
      )}

      {loginPanelId && students.find((s) => s.id === loginPanelId) && (
        <LoginPanel
          student={students.find((s) => s.id === loginPanelId)}
          tr={tr}
          onClose={() => setLoginPanelId(null)}
          onRefresh={refresh}
        />
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      {loading ? (
        <div className="table-wrap" style={{ padding: 16, color: 'var(--muted)' }}>{pa.loading}</div>
      ) : (
        groupedStudents.map((section) => (
          <div className="group-section" key={section.id}>
            <div className="group-section__head">
              <div className="group-section__title">
                {section.name}
                {section.level && <Tag scheme="accent">{section.level}</Tag>}
              </div>
              {section.teacherNames !== null && (
                <span className="group-section__teacher">
                  {section.teacherNames.length ? section.teacherNames.join(', ') : gr.noTeachers}
                </span>
              )}
            </div>
            <div className="group-section__body">
              <table>
                <thead>
                  <tr><th>{pa.colStudent}</th><th>{pa.colParent}</th><th>{pa.colPhone}</th><th>{pa.colEmail}</th><th>{pa.colLastContact}</th><th></th></tr>
                </thead>
                <tbody>
                  {section.rows.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="who">
                          <Avatar tint={tintFor(s.id)} initials={initialsFor(s.name)} />
                          <div className="who__name">{s.name}</div>
                        </div>
                      </td>
                      <td>{s.parentName || '—'} {s.parentRelation && <Tag scheme="neutral">{s.parentRelation}</Tag>}</td>
                      <td className="mono">{s.parentPhone || '—'}</td>
                      <td>{s.parentEmail || '—'}</td>
                      <td className="date">{s.lastContact || '—'}</td>
                      <td>
                        <div className="row-actions">
                          <button className="iconbtn" title={pa.editContact} onClick={() => startEdit(s)}><IconEdit /></button>
                          <button className="iconbtn" title={pa.login.openPanel} onClick={() => toggleLoginPanel(s)}><IconSend /></button>
                          {canMessage && (
                            <button
                              className="iconbtn"
                              title={s.parentLoginEmail ? pa.message : pa.messageNoLogin}
                              disabled={!s.parentLoginEmail || messagingId === s.id}
                              onClick={() => onMessage(s)}
                            >
                              <IconMessage />
                            </button>
                          )}
                          <button
                            className="iconbtn"
                            title={s.parentPhone ? pa.call : pa.callNoPhone}
                            disabled={!s.parentPhone}
                            onClick={() => onCall(s)}
                          >
                            <IconPhone />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
