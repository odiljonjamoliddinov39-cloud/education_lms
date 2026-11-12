import { useEffect, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import Avatar from '../components/Avatar.jsx';
import FileManager from '../components/FileManager.jsx';
import StarRating from '../components/StarRating.jsx';
import Modal from '../components/Modal.jsx';
import { IconPlus, IconEdit, IconTrash, IconSheet } from '../components/icons.jsx';

const emptyForm = { period: '', topic: '', groupId: '', status: 'draft', date: '' };

function initialsFor(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

export default function Lessons({ initialHighlightId, onConsumeInitialHighlight }) {
  const { role } = useAuth();
  const canEdit = Boolean(role?.permissions?.lessons);
  const canRate = Boolean(role?.permissions?.ratings);
  const { t, tr } = useLanguage();
  const le = tr.lessons;
  const fl = tr.fields;
  const rt = tr.ratings;

  const { items: lessons, loading, error, refresh } = useApiList('/lessons');
  const { items: groups } = useApiList('/groups');
  const { items: students } = useApiList('/students');
  const { items: topics } = useApiList('/topics');
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';
  const rosterFor = (groupId) => students.filter((s) => s.groupId === groupId);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [customTopic, setCustomTopic] = useState(false);

  const selectedGroup = groups.find((g) => g.id === form.groupId);
  const topicsForGroup = topics
    .filter((top) => !top.level || !selectedGroup?.level || top.level.toLowerCase() === selectedGroup.level.toLowerCase())
    .sort((a, b) => a.name.localeCompare(b.name));
  // The lesson whose materials and attendance are open, shown as a popup.
  const [detailId, setDetailId] = useState(null);
  const [busyRatingId, setBusyRatingId] = useState(null);
  const [exporting, setExporting] = useState(false);
  // Lessons seeded from a base but not started yet stay out of the way.
  const [showBase, setShowBase] = useState(false);
  const baseCount = lessons.filter((l) => l.baseOnly).length;
  const shown = lessons.filter((l) => showBase || !l.baseOnly);

  // The list is sectioned by the group's teacher, then level, so one teacher's
  // lessons for one level sit together instead of being mixed with the rest.
  const [collapsed, setCollapsed] = useState(() => new Set());
  const sections = [];
  {
    const keyOf = (l) => {
      const g = groups.find((x) => x.id === l.groupId);
      const teacher = g?.teacherNames?.[0] || '';
      const level = (g?.level || '').trim();
      return { teacher, level, key: `${teacher}|${level.toLowerCase()}` };
    };
    const map = new Map();
    for (const l of shown) {
      const k = keyOf(l);
      if (!map.has(k.key)) map.set(k.key, { ...k, rows: [] });
      map.get(k.key).rows.push(l);
    }
    for (const sec of map.values()) {
      sec.rows.sort((a, b) => groupName(a.groupId).localeCompare(groupName(b.groupId)) || String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')));
      sections.push(sec);
    }
    sections.sort((a, b) => (a.teacher || '\uffff').localeCompare(b.teacher || '\uffff') || a.level.localeCompare(b.level));
  }
  const toggleSection = (key) => setCollapsed((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });

  async function onExport() {
    setExporting(true);
    try {
      await downloadFile('/lessons/export', 'lessons.xlsx');
    } catch (err) {
      alert(err instanceof ApiError ? err.message : t('common.exportError'));
    } finally {
      setExporting(false);
    }
  }

  // Arriving from the topbar search briefly flashes and scrolls to the
  // matched lesson's row once the list has actually loaded.
  const [highlightId, setHighlightId] = useState(null);
  useEffect(() => {
    if (!initialHighlightId || loading) return;
    setHighlightId(initialHighlightId);
    document.querySelector(`[data-lesson-row-id="${initialHighlightId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    onConsumeInitialHighlight?.();
    const timer = setTimeout(() => setHighlightId(null), 1800);
    return () => clearTimeout(timer);
  }, [initialHighlightId, loading, onConsumeInitialHighlight]);

  function startCreate() {
    setEditingId(null);
    setForm({ ...emptyForm, groupId: groups[0]?.id || '' });
    setCustomTopic(topics.length === 0);
    setFormError('');
    setShowForm(true);
  }
  function startEdit(l) {
    setEditingId(l.id);
    setForm({ period: l.period, topic: l.topic, groupId: l.groupId, status: l.status, date: l.date || '' });
    setCustomTopic(!topics.some((top) => top.name === l.topic));
    setFormError('');
    setShowForm(true);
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

  // Tashkent date: starting a lesson gives it today's date, which also
  // makes it visible to the group's students.
  async function startToday(l) {
    try {
      await api(`/lessons/${l.id}`, { method: 'PATCH', body: { date: new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10) } });
      await refresh();
    } catch (err) {
      alert(err.message);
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

  const toggleExpand = (id) => setDetailId(id);

  async function markAttendance(lesson, studentId, present) {
    try {
      await api(`/lessons/${lesson.id}/attendance/${studentId}`, { method: 'PATCH', body: { present } });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function rateStudent(lesson, studentId, stars) {
    setBusyRatingId(studentId);
    try {
      await api(`/lessons/${lesson.id}/rating/${studentId}`, { method: 'PATCH', body: { stars } });
      await refresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyRatingId(null);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{le.title}</span>
        {baseCount > 0 && (
          <button className="btn btn--ghost btn--sm" data-testid="lessons-toggle-base" onClick={() => setShowBase((v) => !v)}>
            {showBase ? tr.bases.hideBase : tr.bases.showBase(baseCount)}
          </button>
        )}
        {canEdit && (
          <button className="btn btn--ghost btn--sm" onClick={onExport} disabled={exporting}>
            <IconSheet /> {exporting ? t('common.exporting') : t('common.exportXlsx')}
          </button>
        )}
        {canEdit && (
          <button className="btn btn--primary btn--sm" onClick={startCreate} disabled={groups.length === 0}>
            <IconPlus /> {le.addLesson}
          </button>
        )}
      </div>

      {showForm && (
        <Modal title={editingId ? form.topic : le.addLesson} onClose={() => setShowForm(false)}>
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{le.period}</span>
              <input value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} placeholder={le.periodPlaceholder} required />
            </label>
            <label className="field">
              <span>{tr.schedule.lessonDate}</span>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </label>
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{le.topic}</span>
              {customTopic || topicsForGroup.length === 0 ? (
                <input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} required />
              ) : (
                <select value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} required>
                  <option value="" disabled>{le.selectTopic}</option>
                  {topicsForGroup.map((top) => <option key={top.id} value={top.name}>{top.name}</option>)}
                </select>
              )}
              {topics.length > 0 && (
                <button type="button" className="link-btn" style={{ marginTop: 4 }} onClick={() => setCustomTopic((v) => !v)}>
                  {customTopic ? le.useExistingTopic : le.useCustomTopic}
                </button>
              )}
            </label>
            <label className="field">
              <span>{fl.group}</span>
              <select
                value={form.groupId}
                onChange={(e) => setForm({ ...form, groupId: e.target.value, topic: customTopic ? form.topic : '' })}
                required
              >
                <option value="" disabled>{fl.selectGroup}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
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
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table className="table-cards">
          <thead>
            <tr><th>{le.colPeriod}</th><th>{le.colTopic}</th><th>{le.colGroup}</th><th>{le.colMaterials}</th><th>{le.colStatus}</th><th></th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>{le.loading}</td></tr>
            ) : shown.length === 0 ? (
              <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>{le.noLessons}</td></tr>
            ) : (
              sections.map((sec) => [
                <tr key={`sec-${sec.key}`} className="lesson-section" data-testid="lesson-section">
                  <td colSpan={6}>
                    <button type="button" className="lesson-section__btn" aria-expanded={!collapsed.has(sec.key)} onClick={() => toggleSection(sec.key)}>
                      <span className="lesson-section__caret">{collapsed.has(sec.key) ? '▸' : '▾'}</span>
                      <strong>{sec.teacher || tr.bases.noTeacher}</strong>
                      {sec.level && <Tag scheme="accent">{sec.level}</Tag>}
                      <span className="section__note">{tr.bases.lessonsCount(sec.rows.length)}</span>
                    </button>
                  </td>
                </tr>,
                ...(collapsed.has(sec.key) ? [] : sec.rows.map((l) => {
                const fileCount = l.materials?.length || 0;
                return (
                  <tr key={l.id} data-lesson-row-id={l.id} className={highlightId === l.id ? 'search-highlight' : undefined}>
                    <td className="date" data-label={le.colPeriod}>{l.period}</td>
                    <td className="who__name cell--full">
                      <button className="link-btn" onClick={() => toggleExpand(l.id)}>{l.topic}</button>
                    </td>
                    <td data-label={le.colGroup}><Tag scheme="neutral">{groupName(l.groupId)}</Tag></td>
                    <td data-label={le.colMaterials}>
                      <button className="link-btn" onClick={() => toggleExpand(l.id)}>
                        {tr.files.count(fileCount)}
                      </button>
                    </td>
                    <td data-label={le.colStatus}>
                      {l.baseOnly ? (
                        <span title={tr.bases.notStartedHint}><Tag scheme="warn">{tr.bases.notStarted}</Tag></span>
                      ) : (
                        <Tag scheme={l.status === 'published' ? 'good' : 'neutral'}>{l.status === 'published' ? le.statusPublished : le.statusDraft}</Tag>
                      )}
                    </td>
                    <td className="cell--full">
                      {canEdit && (
                        <div className="row-actions">
                          {l.baseOnly && <button className="btn btn--ghost btn--sm" data-testid="lesson-start" onClick={() => startToday(l)}>{tr.bases.startToday}</button>}
                          <button className="iconbtn" title={t('common.edit')} onClick={() => startEdit(l)}><IconEdit /></button>
                          <button className="iconbtn" title={t('common.delete')} onClick={() => onDelete(l)}><IconTrash /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              }))
              ])
            )}
          </tbody>
        </table>
      </div>

      {lessons.filter((l) => l.id === detailId).map((l) => (
        <Modal key={l.id} wide title={`${l.topic} — ${groupName(l.groupId)}`} onClose={() => setDetailId(null)}>
          <FileManager
            basePath="lessons"
            recordId={l.id}
            fieldName="materials"
            files={l.materials || []}
            label={le.colMaterials}
            canEdit={canEdit}
            allowLink
            onChange={refresh}
          />
          <div className="roster">
            <div className="section__note" style={{ fontWeight: 700, color: 'var(--ink)', padding: '10px 0 4px' }}>{le.attendance}</div>
            {rosterFor(l.groupId).length === 0 && <div className="section__note">{le.noStudentsInGroup}</div>}
            {rosterFor(l.groupId).map((s) => {
              const record = l.attendance?.[s.id];
              const present = record ? record.present : null;
              const ratingRecord = l.ratings?.[s.id];
              const stars = ratingRecord ? ratingRecord.stars : 0;
              return (
                <div className="roster__row" style={{ cursor: 'default' }} key={s.id}>
                  <div className="roster__who">
                    <Avatar tint={1} initials={initialsFor(s.name)} />
                    <span className="roster__name">{s.name}</span>
                  </div>
                  {canRate && (
                    <div className="roster__rate">
                      {stars === 0 && <span className="section__note">{rt.notRated}</span>}
                      <StarRating value={stars} busy={busyRatingId === s.id} onRate={(n) => rateStudent(l, s.id, n)} />
                    </div>
                  )}
                  <div className="roster__attend">
                    {present === null && <span className="section__note">{le.notMarked}</span>}
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn--sm"
                        style={present === true ? { background: 'var(--good)', color: '#fff', borderColor: 'var(--good)' } : undefined}
                        onClick={() => markAttendance(l, s.id, true)}
                        disabled={!canEdit}
                      >
                        {le.present}
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm"
                        style={present === false ? { background: 'var(--bad)', color: '#fff', borderColor: 'var(--bad)' } : undefined}
                        onClick={() => markAttendance(l, s.id, false)}
                        disabled={!canEdit}
                      >
                        {le.absent}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Modal>
      ))}
    </div>
  );
}
