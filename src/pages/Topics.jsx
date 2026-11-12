import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import LessonBases from '../components/LessonBases.jsx';
import { IconPlus, IconEdit, IconTrash } from '../components/icons.jsx';

const emptyForm = { name: '', level: '' };

export default function Topics() {
  const { role } = useAuth();
  const canEdit = Boolean(role?.permissions?.topics);
  const { t, tr } = useLanguage();
  const tp = tr.topics;
  const [tab, setTab] = useState('bases');

  const { items: topics, loading, error, refresh } = useApiList('/topics');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setFormError('');
    setShowForm(true);
  }
  function startEdit(top) {
    setEditingId(top.id);
    setForm({ name: top.name, level: top.level || '' });
    setFormError('');
    setShowForm(true);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      if (editingId) await api(`/topics/${editingId}`, { method: 'PATCH', body: form });
      else await api('/topics', { method: 'POST', body: form });
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : tp.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(top) {
    if (!confirm(tp.confirmDelete(top.name))) return;
    try {
      await api(`/topics/${top.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content">
      <div className="section__head" style={{ marginBottom: 8 }}>
        <span className="section__title">{tp.title}</span>
      </div>
      <div className="filters" role="tablist">
        {[['bases', tr.bases.tabBases], ['topics', tr.bases.tabTopics]].map(([key, label]) => (
          <button key={key} role="tab" className="filter" data-testid={`topics-tab-${key}`} data-active={tab === key} aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === 'bases' && <LessonBases canEdit={canEdit} canBuild={canEdit && Boolean(role?.unscoped)} />}

      {tab === 'topics' && <>
      <div className="section__head">
        {canEdit && (
          <button className="btn btn--primary btn--sm" onClick={startCreate}>
            <IconPlus /> {tp.addTopic}
          </button>
        )}
      </div>

      {showForm && (
        <Modal title={editingId ? tp.editTopic : tp.addTopic} onClose={() => setShowForm(false)}>
          <form className="panel-form" onSubmit={onSubmit}>
            <div className="panel-form__grid">
              <label className="field" style={{ gridColumn: 'span 2' }}>
                <span>{tp.name}</span>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </label>
              <label className="field">
                <span>{tp.level}</span>
                <input value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder={tp.levelPlaceholder} />
              </label>
            </div>

            {formError && <div className="login__error">{formError}</div>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>{t('common.cancel')}</button>
              <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
                {busy ? t('common.saving') : editingId ? t('common.saveChanges') : tp.addTopic}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table className="table-cards">
          <thead>
            <tr><th>{tp.colName}</th><th>{tp.colLevel}</th><th></th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>{tp.loading}</td></tr>
            ) : topics.length === 0 ? (
              <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>{tp.noTopics}</td></tr>
            ) : (
              topics.map((top) => (
                <tr key={top.id}>
                  <td className="who__name cell--full">{top.name}</td>
                  <td data-label={tp.colLevel}>{top.level ? <Tag scheme="neutral">{top.level}</Tag> : <span className="section__note">{tp.anyLevel}</span>}</td>
                  <td className="cell--full">
                    {canEdit && (
                      <div className="row-actions">
                        <button className="iconbtn" title={t('common.edit')} onClick={() => startEdit(top)}><IconEdit /></button>
                        <button className="iconbtn" title={t('common.delete')} onClick={() => onDelete(top)}><IconTrash /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      </>}
    </div>
  );
}
