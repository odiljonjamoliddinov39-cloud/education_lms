import { useMemo, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import { IconPlus, IconEdit, IconTrash } from '../components/icons.jsx';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'pending', label: 'Pending' },
  { key: 'overdue', label: 'Overdue' },
];
const statusTag = { paid: ['good', 'Paid'], pending: ['warn', 'Pending'], overdue: ['bad', 'Overdue'] };

function initialsFor(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}
function tintFor(id) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % 4;
  return hash + 1;
}

const emptyForm = {
  name: '', groupId: '', paymentStatus: 'pending', amountDue: '', dueDate: '',
  parentName: '', parentRelation: '', parentPhone: '', parentEmail: '', lastContact: '',
};

export default function Students() {
  const { items: students, loading, error, refresh } = useApiList('/students');
  const { items: groups } = useApiList('/groups');
  const [filter, setFilter] = useState('all');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';
  const groupLevel = (id) => groups.find((g) => g.id === id)?.level || '';

  const counts = useMemo(() => {
    const c = { all: students.length, paid: 0, pending: 0, overdue: 0 };
    students.forEach((s) => { c[s.paymentStatus] = (c[s.paymentStatus] || 0) + 1; });
    return c;
  }, [students]);
  const rows = filter === 'all' ? students : students.filter((s) => s.paymentStatus === filter);

  function startCreate() {
    setEditingId(null);
    setForm({ ...emptyForm, groupId: groups[0]?.id || '' });
    setFormError('');
    setShowForm(true);
  }
  function startEdit(s) {
    setEditingId(s.id);
    setForm({ ...emptyForm, ...s, amountDue: String(s.amountDue ?? '') });
    setFormError('');
    setShowForm(true);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const body = { ...form, amountDue: Number(form.amountDue) || 0 };
      if (editingId) await api(`/students/${editingId}`, { method: 'PATCH', body });
      else await api('/students', { method: 'POST', body });
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save the student');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(s) {
    if (!confirm(`Remove ${s.name}? This can't be undone.`)) return;
    try {
      await api(`/students/${s.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <div className="filters" style={{ marginBottom: 0 }}>
          {FILTERS.map((f) => (
            <button key={f.key} className="filter" data-active={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label} · {counts[f.key] || 0}
            </button>
          ))}
        </div>
        <button className="btn btn--primary btn--sm" onClick={startCreate} disabled={groups.length === 0}>
          <IconPlus /> Add Student
        </button>
      </div>

      {showForm && (
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field">
              <span>Full name</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
            <label className="field">
              <span>Group</span>
              <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} required>
                <option value="" disabled>Select a group</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name} — {g.level}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Payment status</span>
              <select value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })}>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="overdue">Overdue</option>
              </select>
            </label>
            <label className="field">
              <span>Amount due ($)</span>
              <input type="number" min="0" value={form.amountDue} onChange={(e) => setForm({ ...form, amountDue: e.target.value })} />
            </label>
            <label className="field">
              <span>Due date (free text)</span>
              <input value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} placeholder="Nov 5, or Paid Nov 1" />
            </label>
            <label className="field">
              <span>Parent / guardian name</span>
              <input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} />
            </label>
            <label className="field">
              <span>Relation</span>
              <input value={form.parentRelation} onChange={(e) => setForm({ ...form, parentRelation: e.target.value })} placeholder="Mother / Father" />
            </label>
            <label className="field">
              <span>Parent phone</span>
              <input value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />
            </label>
            <label className="field">
              <span>Parent email</span>
              <input type="email" value={form.parentEmail} onChange={(e) => setForm({ ...form, parentEmail: e.target.value })} />
            </label>
            <label className="field">
              <span>Last contact (free text)</span>
              <input value={form.lastContact} onChange={(e) => setForm({ ...form, lastContact: e.target.value })} placeholder="Oct 30" />
            </label>
          </div>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? 'Saving…' : editingId ? 'Save Changes' : 'Add Student'}
            </button>
          </div>
        </form>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Student</th><th>Group / Level</th><th>Payment</th><th>Amount Due</th><th>Due Date</th><th>Parent</th><th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>Loading students…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>No students yet.</td></tr>
            ) : (
              rows.map((s) => {
                const [scheme, label] = statusTag[s.paymentStatus] || statusTag.pending;
                return (
                  <tr key={s.id}>
                    <td>
                      <div className="who">
                        <Avatar tint={tintFor(s.id)} initials={initialsFor(s.name)} />
                        <div className="who__name">{s.name}</div>
                      </div>
                    </td>
                    <td>{groupName(s.groupId)} <Tag scheme="neutral">{groupLevel(s.groupId)}</Tag></td>
                    <td><Tag scheme={scheme} dot>{label}</Tag></td>
                    <td className="amt">{s.amountDue ? `$${s.amountDue}` : '—'}</td>
                    <td className="date">{s.dueDate}</td>
                    <td>{s.parentName}</td>
                    <td>
                      <div className="row-actions">
                        <button className="iconbtn" title="Edit" onClick={() => startEdit(s)}><IconEdit /></button>
                        <button className="iconbtn" title="Remove" onClick={() => onDelete(s)}><IconTrash /></button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
