import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import { IconMessage, IconPhone, IconEdit, IconSend } from '../components/icons.jsx';

function TelegramLinkPanel({ student, tr, onClose, onRefresh }) {
  const tg = tr.parents.telegram;
  const [invites, setInvites] = useState(null);
  const [busyRole, setBusyRole] = useState(null);
  const [error, setError] = useState('');

  async function loadInvites() {
    try {
      const res = await api(`/students/${student.id}/invites`);
      setInvites(res.items);
    } catch {
      setInvites([]);
    }
  }

  useEffect(() => { loadInvites(); }, [student.id]);

  async function generate(role) {
    setError('');
    setBusyRole(role);
    try {
      const res = await api(`/students/${student.id}/invites`, { method: 'POST', body: { role } });
      setInvites((prev) => [...(prev || []), res.invite]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tg.errorGeneric);
    } finally {
      setBusyRole(null);
    }
  }

  function pendingCodeFor(role) {
    if (!invites) return null;
    const candidates = invites.filter((i) => i.role === role && !i.used);
    return candidates[candidates.length - 1] || null;
  }

  function RoleRow({ role, label, linked }) {
    const pending = pendingCodeFor(role);
    return (
      <div className="tg-role">
        <div className="tg-role__head">
          <span className="tg-role__label">{label}</span>
          <Tag scheme={linked ? 'good' : 'neutral'}>{linked ? tg.linked : tg.notLinked}</Tag>
        </div>
        {!linked && (
          pending ? (
            <>
              <div className="section__note">{tg.codeHint}</div>
              <div className="code-hint mono">/start {pending.code}</div>
            </>
          ) : (
            <button type="button" className="btn btn--ghost btn--sm" disabled={busyRole === role} onClick={() => generate(role)}>
              {busyRole === role ? tg.generating : tg.generateCode}
            </button>
          )
        )}
      </div>
    );
  }

  return (
    <div className="panel-form">
      <div>
        <div className="who__name">{tg.title} — {student.name}</div>
        <div className="section__note">{tg.subtitle}</div>
      </div>
      <div className="panel-form__grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <RoleRow role="parent" label={tg.parentRole} linked={Boolean(student.parentTelegramId)} />
        <RoleRow role="student" label={tg.studentRole} linked={Boolean(student.studentTelegramId)} />
      </div>
      {error && <div className="login__error">{error}</div>}
      <div className="panel-form__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => { loadInvites(); onRefresh(); }}>{tg.refresh}</button>
        <button type="button" className="btn btn--primary btn--sm" onClick={onClose}>{tg.close}</button>
      </div>
    </div>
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

export default function Parents() {
  const { t, tr } = useLanguage();
  const pa = tr.parents;
  const fl = tr.fields;
  const { items: students, loading, error, refresh } = useApiList('/students');
  const { items: groups } = useApiList('/groups');
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ parentName: '', parentRelation: '', parentPhone: '', parentEmail: '', lastContact: '' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tgPanelId, setTgPanelId] = useState(null);

  function startEdit(s) {
    setTgPanelId(null);
    setEditingId(s.id);
    setForm({
      parentName: s.parentName || '', parentRelation: s.parentRelation || '',
      parentPhone: s.parentPhone || '', parentEmail: s.parentEmail || '', lastContact: s.lastContact || '',
    });
    setFormError('');
  }

  function toggleTelegramPanel(s) {
    setEditingId(null);
    setTgPanelId((current) => (current === s.id ? null : s.id));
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
      )}

      {tgPanelId && students.find((s) => s.id === tgPanelId) && (
        <TelegramLinkPanel
          student={students.find((s) => s.id === tgPanelId)}
          tr={tr}
          onClose={() => setTgPanelId(null)}
          onRefresh={refresh}
        />
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>{pa.colStudent}</th><th>{pa.colParent}</th><th>{pa.colPhone}</th><th>{pa.colEmail}</th><th>{pa.colLastContact}</th><th></th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>{pa.loading}</td></tr>
            ) : (
              students.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="who">
                      <Avatar tint={tintFor(s.id)} initials={initialsFor(s.name)} />
                      <div>
                        <div className="who__name">{s.name}</div>
                        <Tag scheme="neutral">{groupName(s.groupId)}</Tag>
                      </div>
                    </div>
                  </td>
                  <td>{s.parentName || '—'} {s.parentRelation && <Tag scheme="neutral">{s.parentRelation}</Tag>}</td>
                  <td className="mono">{s.parentPhone || '—'}</td>
                  <td>{s.parentEmail || '—'}</td>
                  <td className="date">{s.lastContact || '—'}</td>
                  <td>
                    <div className="row-actions">
                      <button className="iconbtn" title={pa.editContact} onClick={() => startEdit(s)}><IconEdit /></button>
                      <button className="iconbtn" title={pa.telegram.openPanel} onClick={() => toggleTelegramPanel(s)}><IconSend /></button>
                      <button className="iconbtn" title={pa.message}><IconMessage /></button>
                      <button className="iconbtn" title={pa.call}><IconPhone /></button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
