import { Fragment, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { computeProgress } from '../lib/progress.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import Tag from '../components/Tag.jsx';
import Avatar from '../components/Avatar.jsx';
import FileManager from '../components/FileManager.jsx';
import FilePreviewModal from '../components/FilePreviewModal.jsx';
import Modal from '../components/Modal.jsx';
import { IconPlus, IconEdit, IconTrash, IconDownload, IconSheet } from '../components/icons.jsx';

const emptyForm = { title: '', groupId: '', assignedDate: '', dueDate: '' };

function SubmissionDetail({ hw, student, submission, onSaved }) {
  const { t, tr } = useLanguage();
  const hw_ = tr.homework;
  const fl = tr.files;
  const [comment, setComment] = useState(submission.comment || '');
  const [busy, setBusy] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const files = submission.files || [];

  async function onDownload(f) {
    try {
      await downloadFile(`/homework/${hw.id}/submissions/${student.id}/files/${f.id}`, f.originalName);
    } catch (err) {
      alert(err.message);
    }
  }

  async function saveComment() {
    setBusy(true);
    try {
      const { item } = await api(`/homework/${hw.id}/submissions/${student.id}`, { method: 'PATCH', body: { comment } });
      onSaved(item);
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="submission-detail">
      {files.length === 0 ? (
        <div className="section__note">{hw_.noSubmissionFiles}</div>
      ) : (
        <ul className="file-list">
          {files.map((f) => (
            <li key={f.id} className="file-list__row">
              <button type="button" className="file-list__name file-list__name--clickable" onClick={() => setPreviewFile(f)}>
                {f.originalName}
              </button>
              <button type="button" className="iconbtn" title={fl.download} onClick={() => onDownload(f)}>
                <IconDownload />
              </button>
            </li>
          ))}
        </ul>
      )}

      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          downloadPath={`/homework/${hw.id}/submissions/${student.id}/files/${previewFile.id}`}
          onClose={() => setPreviewFile(null)}
        />
      )}
      <label className="field">
        <span>{hw_.comment}</span>
        <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={hw_.commentPlaceholder} />
      </label>
      <div className="panel-form__actions">
        <button type="button" className="btn btn--primary btn--sm" onClick={saveComment} disabled={busy}>
          {busy ? t('common.saving') : hw_.saveComment}
        </button>
      </div>
    </div>
  );
}

function initialsFor(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}
function fillColor(pct) {
  if (pct >= 80) return 'var(--good)';
  if (pct >= 40) return 'var(--warn)';
  return 'var(--bad)';
}
function statusFor(pct, hw) {
  if (pct === 100) return ['good', hw.statusComplete];
  if (pct >= 80) return ['good', hw.statusOnTrack];
  if (pct >= 40) return ['warn', hw.statusDueSoon];
  if (pct > 0) return ['bad', hw.statusOverdue];
  return ['neutral', hw.statusNotStarted];
}

export default function Homework() {
  const { role } = useAuth();
  const canEdit = Boolean(role?.permissions?.homework);
  const { t, tr } = useLanguage();
  const hw_ = tr.homework;
  const fl = tr.fields;
  const { items: homework, loading, error, refresh } = useApiList('/homework');
  const { items: groups } = useApiList('/groups');
  const { items: students, refresh: refreshStudents } = useApiList('/students');
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());
  const [expandedSubmissions, setExpandedSubmissions] = useState(() => new Set());
  const [exporting, setExporting] = useState(false);

  async function onExport() {
    setExporting(true);
    try {
      await downloadFile('/homework/export', 'homework.xlsx');
    } catch (err) {
      alert(err instanceof ApiError ? err.message : t('common.exportError'));
    } finally {
      setExporting(false);
    }
  }

  function rosterFor(groupId) {
    return students.filter((s) => s.groupId === groupId);
  }
  function progressFor(hw) {
    return computeProgress(hw, students);
  }

  function startCreate() {
    setEditingId(null);
    setForm({ ...emptyForm, groupId: groups[0]?.id || '' });
    setFormError('');
    setShowForm(true);
  }
  function startEdit(hw) {
    setEditingId(hw.id);
    setForm({ title: hw.title, groupId: hw.groupId, assignedDate: hw.assignedDate, dueDate: hw.dueDate });
    setFormError('');
    setShowForm(true);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      if (editingId) await api(`/homework/${editingId}`, { method: 'PATCH', body: form });
      else await api('/homework', { method: 'POST', body: form });
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : hw_.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(hw) {
    if (!confirm(hw_.confirmDelete(hw.title))) return;
    try {
      await api(`/homework/${hw.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  function toggleExpand(id) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleSubmissionDetail(hwId, studentId) {
    const key = `${hwId}:${studentId}`;
    setExpandedSubmissions((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  async function toggleSubmission(hw, studentId, submitted) {
    try {
      await api(`/homework/${hw.id}/submissions/${studentId}`, { method: 'PATCH', body: { submitted } });
      await refresh();
      await refreshStudents();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{hw_.title}</span>
        {canEdit && (
          <button className="btn btn--ghost btn--sm" onClick={onExport} disabled={exporting}>
            <IconSheet /> {exporting ? t('common.exporting') : t('common.exportXlsx')}
          </button>
        )}
        <button className="btn btn--primary btn--sm" onClick={startCreate} disabled={groups.length === 0}>
          <IconPlus /> {hw_.newAssignment}
        </button>
      </div>

      {showForm && (
        <Modal title={editingId ? form.title : hw_.newAssignment} onClose={() => setShowForm(false)}>
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{hw_.assignmentTitle}</span>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </label>
            <label className="field">
              <span>{fl.group}</span>
              <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} required>
                <option value="" disabled>{fl.selectGroup}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>{hw_.assignedDate}</span>
              <input value={form.assignedDate} onChange={(e) => setForm({ ...form, assignedDate: e.target.value })} placeholder="Nov 1" required />
            </label>
            <label className="field">
              <span>{hw_.dueDate}</span>
              <input value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} placeholder="Nov 8" required />
            </label>
          </div>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? t('common.saving') : editingId ? t('common.saveChanges') : hw_.newAssignment}
            </button>
          </div>
        </form>
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>{hw_.colAssignment}</th><th>{hw_.colGroup}</th><th>{hw_.colAssigned}</th><th>{hw_.colDue}</th><th>{hw_.colSubmitted}</th><th>{hw_.colStatus}</th><th></th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>{hw_.loading}</td></tr>
            ) : homework.length === 0 ? (
              <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>{hw_.noAssignments}</td></tr>
            ) : (
              homework.map((hw) => {
                const { done, total, pct } = progressFor(hw);
                const [scheme, label] = statusFor(pct, hw_);
                return (
                  <tr key={hw.id}>
                    <td className="who__name">
                      <button className="link-btn" onClick={() => toggleExpand(hw.id)}>{hw.title}</button>
                    </td>
                    <td><Tag scheme="neutral">{groupName(hw.groupId)}</Tag></td>
                    <td className="date">{hw.assignedDate}</td>
                    <td className="date">{hw.dueDate}</td>
                    <td style={{ minWidth: 140 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div className="progress" style={{ flex: 1 }}><span style={{ width: `${pct}%`, background: fillColor(pct) }} /></div>
                        <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)', flexShrink: 0 }}>{done}/{total}</span>
                      </div>
                    </td>
                    <td><Tag scheme={scheme}>{label}</Tag></td>
                    <td>
                      {canEdit && (
                        <div className="row-actions">
                          <button className="iconbtn" title={t('common.edit')} onClick={() => startEdit(hw)}><IconEdit /></button>
                          <button className="iconbtn" title={t('common.delete')} onClick={() => onDelete(hw)}><IconTrash /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {homework.filter((hw) => expanded.has(hw.id)).map((hw) => (
        <div className="row-detail" key={hw.id}>
          <div className="row-detail__head">{hw.title} — {groupName(hw.groupId)}</div>
          <FileManager
            basePath="homework"
            recordId={hw.id}
            fieldName="attachments"
            files={hw.attachments || []}
            label={tr.files.attachments}
            canEdit={canEdit}
            onChange={refresh}
          />
          <div className="roster">
            {rosterFor(hw.groupId).length === 0 && <div className="section__note">{hw_.noStudentsInGroup}</div>}
            {rosterFor(hw.groupId).map((s) => {
              const submission = hw.submissions?.[s.id] || {};
              const submitted = Boolean(submission.submitted);
              const fileCount = submission.files?.length || 0;
              const detailKey = `${hw.id}:${s.id}`;
              const detailOpen = expandedSubmissions.has(detailKey);
              return (
                <Fragment key={s.id}>
                  <label className="roster__row">
                    <div className="roster__who">
                      <Avatar tint={1} initials={initialsFor(s.name)} />
                      <span className="roster__name">{s.name}</span>
                    </div>
                    <div className="roster__attend">
                      {fileCount > 0 && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => toggleSubmissionDetail(hw.id, s.id)}
                        >
                          {hw_.viewSubmission} ({fileCount})
                        </button>
                      )}
                      <input
                        type="checkbox"
                        checked={submitted}
                        onChange={(e) => toggleSubmission(hw, s.id, e.target.checked)}
                      />
                      <span className="section__note">{submitted ? hw_.submitted : hw_.notSubmitted}</span>
                    </div>
                  </label>
                  {detailOpen && (
                    <SubmissionDetail
                      hw={hw}
                      student={s}
                      submission={submission}
                      onSaved={refresh}
                    />
                  )}
                </Fragment>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
