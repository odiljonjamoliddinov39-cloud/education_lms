import { Fragment, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { computeProgress } from '../lib/progress.js';
import Tag from '../components/Tag.jsx';
import Avatar from '../components/Avatar.jsx';
import { IconPlus, IconEdit, IconTrash } from '../components/icons.jsx';

const emptyForm = { title: '', groupId: '', assignedDate: '', dueDate: '' };

function initialsFor(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}
function fillColor(pct) {
  if (pct >= 80) return 'var(--good)';
  if (pct >= 40) return 'var(--warn)';
  return 'var(--bad)';
}
function statusFor(pct) {
  if (pct === 100) return ['good', 'Complete'];
  if (pct >= 80) return ['good', 'On Track'];
  if (pct >= 40) return ['warn', 'Due Soon'];
  if (pct > 0) return ['bad', 'Overdue'];
  return ['neutral', 'Not Started'];
}

export default function Homework() {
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
      setFormError(err instanceof ApiError ? err.message : 'Could not save the assignment');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(hw) {
    if (!confirm(`Delete "${hw.title}"? This can't be undone.`)) return;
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
        <span className="section__title">Assignments</span>
        <button className="btn btn--primary btn--sm" onClick={startCreate} disabled={groups.length === 0}>
          <IconPlus /> New Assignment
        </button>
      </div>

      {showForm && (
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>Title</span>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </label>
            <label className="field">
              <span>Group</span>
              <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} required>
                <option value="" disabled>Select a group</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Assigned date</span>
              <input value={form.assignedDate} onChange={(e) => setForm({ ...form, assignedDate: e.target.value })} placeholder="Nov 1" required />
            </label>
            <label className="field">
              <span>Due date</span>
              <input value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} placeholder="Nov 8" required />
            </label>
          </div>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? 'Saving…' : editingId ? 'Save Changes' : 'Create Assignment'}
            </button>
          </div>
        </form>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Assignment</th><th>Group</th><th>Assigned</th><th>Due</th><th>Submitted</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>Loading…</td></tr>
            ) : homework.length === 0 ? (
              <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>No assignments yet.</td></tr>
            ) : (
              homework.map((hw) => {
                const { done, total, pct } = progressFor(hw);
                const [scheme, label] = statusFor(pct);
                const isOpen = expanded.has(hw.id);
                return (
                  <Fragment key={hw.id}>
                    <tr>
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
                        <div className="row-actions">
                          <button className="iconbtn" title="Edit" onClick={() => startEdit(hw)}><IconEdit /></button>
                          <button className="iconbtn" title="Delete" onClick={() => onDelete(hw)}><IconTrash /></button>
                        </div>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={7} style={{ background: 'var(--surface-2)', padding: 0 }}>
                          <div className="roster">
                            {rosterFor(hw.groupId).length === 0 && <div className="section__note">No students in this group yet.</div>}
                            {rosterFor(hw.groupId).map((s) => {
                              const submitted = Boolean(hw.submissions?.[s.id]?.submitted);
                              return (
                                <label key={s.id} className="roster__row">
                                  <Avatar tint={1} initials={initialsFor(s.name)} />
                                  <span className="roster__name">{s.name}</span>
                                  <span style={{ flex: 1 }} />
                                  <input
                                    type="checkbox"
                                    checked={submitted}
                                    onChange={(e) => toggleSubmission(hw, s.id, e.target.checked)}
                                  />
                                  <span className="section__note">{submitted ? 'Submitted' : 'Not submitted'}</span>
                                </label>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
