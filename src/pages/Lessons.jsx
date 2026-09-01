import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import { IconFile, IconVideo, IconSlides, IconPlus, IconEdit, IconTrash } from '../components/icons.jsx';

const MAT_ICON = { pdf: IconFile, video: IconVideo, slides: IconSlides };
const MATERIAL_TYPES = ['pdf', 'video', 'slides'];

const emptyForm = { date: '', topic: '', groupId: '', materials: [], status: 'draft' };

export default function Lessons() {
  const { t, tr } = useLanguage();
  const le = tr.lessons;
  const fl = tr.fields;
  const MAT_LABEL = { pdf: le.materialPdf, video: le.materialVideo, slides: le.materialSlides };

  const { items: lessons, loading, error, refresh } = useApiList('/lessons');
  const { items: groups } = useApiList('/groups');
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function startCreate() {
    setEditingId(null);
    setForm({ ...emptyForm, groupId: groups[0]?.id || '' });
    setFormError('');
    setShowForm(true);
  }
  function startEdit(l) {
    setEditingId(l.id);
    setForm({ date: l.date, topic: l.topic, groupId: l.groupId, materials: l.materials || [], status: l.status });
    setFormError('');
    setShowForm(true);
  }
  function toggleMaterial(type) {
    setForm((f) => ({
      ...f,
      materials: f.materials.includes(type) ? f.materials.filter((m) => m !== type) : [...f.materials, type],
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      if (editingId) await api(`/lessons/${editingId}`, { method: 'PATCH', body: form });
      else await api('/lessons', { method: 'POST', body: form });
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : le.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(l) {
    if (!confirm(le.confirmDelete(l.topic))) return;
    try {
      await api(`/lessons/${l.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{le.title}</span>
        <button className="btn btn--primary btn--sm" onClick={startCreate} disabled={groups.length === 0}>
          <IconPlus /> {le.addLesson}
        </button>
      </div>

      {showForm && (
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{le.date}</span>
              <input value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} placeholder={le.datePlaceholder} required />
            </label>
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{le.topic}</span>
              <input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} required />
            </label>
            <label className="field">
              <span>{fl.group}</span>
              <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} required>
                <option value="" disabled>{fl.selectGroup}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          </div>

          <div className="field">
            <span>{le.materials}</span>
            <div className="checkbox-row">
              {MATERIAL_TYPES.map((type) => (
                <label key={type} className="checkbox-chip">
                  <input type="checkbox" checked={form.materials.includes(type)} onChange={() => toggleMaterial(type)} />
                  {MAT_LABEL[type]}
                </label>
              ))}
            </div>
          </div>

          <div className="field">
            <span>{le.status}</span>
            <div className="checkbox-row">
              <label className="checkbox-chip">
                <input type="radio" name="status" checked={form.status === 'draft'} onChange={() => setForm({ ...form, status: 'draft' })} /> {le.statusDraft}
              </label>
              <label className="checkbox-chip">
                <input type="radio" name="status" checked={form.status === 'published'} onChange={() => setForm({ ...form, status: 'published' })} /> {le.statusPublished}
              </label>
            </div>
          </div>

          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? t('common.saving') : editingId ? t('common.saveChanges') : le.addLesson}
            </button>
          </div>
        </form>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>{le.colDate}</th><th>{le.colTopic}</th><th>{le.colGroup}</th><th>{le.colMaterials}</th><th>{le.colStatus}</th><th></th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>{le.loading}</td></tr>
            ) : lessons.length === 0 ? (
              <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>{le.noLessons}</td></tr>
            ) : (
              lessons.map((l) => (
                <tr key={l.id}>
                  <td className="date">{l.date}</td>
                  <td className="who__name">{l.topic}</td>
                  <td><Tag scheme="neutral">{groupName(l.groupId)}</Tag></td>
                  <td>
                    <div className="chip-row">
                      {(l.materials || []).map((m) => {
                        const MatIcon = MAT_ICON[m];
                        return (
                          <Tag scheme="accent" key={m}>
                            <span className="material-icon"><MatIcon /></span>{MAT_LABEL[m]}
                          </Tag>
                        );
                      })}
                      {(!l.materials || l.materials.length === 0) && <span className="section__note">{t('common.none')}</span>}
                    </div>
                  </td>
                  <td><Tag scheme={l.status === 'published' ? 'good' : 'neutral'}>{l.status === 'published' ? le.statusPublished : le.statusDraft}</Tag></td>
                  <td>
                    <div className="row-actions">
                      <button className="iconbtn" title={t('common.edit')} onClick={() => startEdit(l)}><IconEdit /></button>
                      <button className="iconbtn" title={t('common.delete')} onClick={() => onDelete(l)}><IconTrash /></button>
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
