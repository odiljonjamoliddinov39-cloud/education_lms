import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ROLE_LABELS } from '../roles.js';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import { IconPlus, IconTrash } from '../components/icons.jsx';

const ROLE_TINT = { administrator: 1, sales_manager: 2, teacher: 3 };

function initialsFor(name) {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

const emptyForm = { name: '', email: '', password: '', role: 'teacher' };

export default function Team() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const { users } = await api('/users');
      setUsers(users);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onCreate(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api('/users', { method: 'POST', body: form });
      setForm(emptyForm);
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create the account');
    } finally {
      setBusy(false);
    }
  }

  async function onRoleChange(u, role) {
    try {
      await api(`/users/${u.id}`, { method: 'PATCH', body: { role } });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function onToggleActive(u) {
    try {
      await api(`/users/${u.id}`, { method: 'PATCH', body: { active: !u.active } });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function onDelete(u) {
    if (!confirm(`Remove ${u.name}'s account? This can't be undone.`)) return;
    try {
      await api(`/users/${u.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">Team &amp; Roles</span>
        <button className="btn btn--primary btn--sm" onClick={() => setShowForm((s) => !s)}>
          <IconPlus /> Create Account
        </button>
      </div>

      {showForm && (
        <form className="panel-form" onSubmit={onCreate}>
          <div className="panel-form__grid">
            <label className="field">
              <span>Full name</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Jordan Reyes"
                required
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="jordan@academy.edu"
                required
              />
            </label>
            <label className="field">
              <span>Temporary password</span>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="At least 8 characters"
                minLength={8}
                required
              />
            </label>
            <label className="field">
              <span>Role</span>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {Object.entries(ROLE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? 'Creating…' : 'Create Account'}
            </button>
          </div>
        </form>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Created</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ color: 'var(--muted)' }}>
                  Loading accounts…
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="who">
                      <Avatar tint={ROLE_TINT[u.role] ?? 4} initials={initialsFor(u.name)} />
                      <div className="who__name">
                        {u.name} {u.id === me.id && <span className="section__note">(you)</span>}
                      </div>
                    </div>
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <select value={u.role} onChange={(e) => onRoleChange(u, e.target.value)} disabled={u.id === me.id}>
                      {Object.entries(ROLE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <button
                      className="tag-btn"
                      onClick={() => onToggleActive(u)}
                      disabled={u.id === me.id}
                      title={u.active ? 'Click to deactivate' : 'Click to reactivate'}
                    >
                      <Tag scheme={u.active ? 'good' : 'neutral'} dot>
                        {u.active ? 'Active' : 'Inactive'}
                      </Tag>
                    </button>
                  </td>
                  <td className="date">{new Date(u.createdAt).toLocaleDateString()}</td>
                  <td>
                    <div className="row-actions">
                      <button className="iconbtn" title="Remove account" onClick={() => onDelete(u)} disabled={u.id === me.id}>
                        <IconTrash />
                      </button>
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
