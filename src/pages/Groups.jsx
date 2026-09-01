import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Tag from '../components/Tag.jsx';
import { IconPlus, IconEdit, IconTrash } from '../components/icons.jsx';

const emptySession = () => ({ day: 'Mon', time: '', room: '' });
const emptyForm = () => ({ name: '', level: '', instructor: '', sessions: [emptySession()] });

export default function Groups() {
  const { user } = useAuth();
  const canEdit = user.role === 'administrator';
  const { items: groups, loading, error, refresh } = useApiList('/groups');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError('');
    setShowForm(true);
  }

  function startEdit(g) {
    setEditingId(g.id);
    setForm({ name: g.name, level: g.level, instructor: g.instructor, sessions: g.sessions.length ? g.sessions : [emptySession()] });
    setFormError('');
    setShowForm(true);
  }

  function updateSession(idx, patch) {
    setForm((f) => ({ ...f, sessions: f.sessions.map((s, i) => (i === idx ? { ...s, ...patch } : s)) }));
  }
  function addSession() {
    setForm((f) => ({ ...f, sessions: [...f.sessions, emptySession()] }));
  }
  function removeSession(idx) {
    setForm((f) => ({ ...f, sessions: f.sessions.filter((_, i) => i !== idx) }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const body = { ...form, sessions: form.sessions.filter((s) => s.time && s.room) };
      if (editingId) await api(`/groups/${editingId}`, { method: 'PATCH', body });
      else await api('/groups', { method: 'POST', body });
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save the group');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(g) {
    if (!confirm(`Delete ${g.name}? This can't be undone.`)) return;
    try {
      await api(`/groups/${g.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">Active Groups</span>
        {canEdit ? (
          <button className="btn btn--primary btn--sm" onClick={startCreate}>
            <IconPlus /> Create Group
          </button>
        ) : (
          <span className="section__note">{groups.length} groups</span>
        )}
      </div>

      {showForm && (
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field">
              <span>Group name</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Orbital Mechanics" required />
            </label>
            <label className="field">
              <span>Level</span>
              <input value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder="Level 2" required />
            </label>
            <label className="field">
              <span>Instructor</span>
              <input value={form.instructor} onChange={(e) => setForm({ ...form, instructor: e.target.value })} placeholder="Dr. Aris Thorne" required />
            </label>
          </div>

          <div className="field">
            <span>Weekly sessions</span>
            {form.sessions.map((s, i) => (
              <div className="session-row" key={i}>
                <select value={s.day} onChange={(e) => updateSession(i, { day: e.target.value })}>
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <input value={s.time} onChange={(e) => updateSession(i, { time: e.target.value })} placeholder="16:00–17:30" />
                <input value={s.room} onChange={(e) => updateSession(i, { room: e.target.value })} placeholder="Room B2" />
                <button type="button" className="iconbtn" onClick={() => removeSession(i)} title="Remove session">
                  <IconTrash />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn--ghost btn--sm" onClick={addSession} style={{ alignSelf: 'flex-start' }}>
              <IconPlus /> Add session
            </button>
          </div>

          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? 'Saving…' : editingId ? 'Save Changes' : 'Create Group'}
            </button>
          </div>
        </form>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}
      {loading ? (
        <p className="section__note">Loading groups…</p>
      ) : (
        <div className="card-grid">
          {groups.map((g) => (
            <div className="group-card" key={g.id}>
              <div className="group-card__head">
                <div>
                  <div className="group-card__name">{g.name}</div>
                  <div className="group-card__meta" style={{ marginTop: 4 }}>{g.instructor}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Tag scheme="accent">{g.level}</Tag>
                  {canEdit && (
                    <>
                      <button className="iconbtn" title="Edit" onClick={() => startEdit(g)}><IconEdit /></button>
                      <button className="iconbtn" title="Delete" onClick={() => onDelete(g)}><IconTrash /></button>
                    </>
                  )}
                </div>
              </div>
              <div className="group-card__meta">{g.studentCount} student{g.studentCount === 1 ? '' : 's'}</div>
              <ul className="timetable">
                {g.sessions.map((s, i) => (
                  <li key={i}>
                    <span className="day">{s.day}</span>
                    <span className="time">{s.time}</span>
                    <span className="room">{s.room}</span>
                  </li>
                ))}
                {g.sessions.length === 0 && <li className="section__note">No sessions scheduled yet</li>}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
