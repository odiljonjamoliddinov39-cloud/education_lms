import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import { IconPlus, IconTrash, IconEdit, IconLock } from '../components/icons.jsx';

const SECTIONS = ['students', 'groups', 'lessons', 'homework', 'ratings', 'team', 'messages', 'events'];

function initialsFor(name) {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function tintFor(id) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % 4;
  return hash + 1;
}

const emptyAccountForm = { name: '', email: '', password: '', role: '' };
const emptyRoleForm = () => ({ name: '', unscoped: false, permissions: Object.fromEntries(SECTIONS.map((s) => [s, false])) });

function RoleForm({ initial, onCancel, onSaved, tm, t }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isEdit = Boolean(initial.id);

  function toggleSection(section) {
    setForm((f) => ({ ...f, permissions: { ...f.permissions, [section]: !f.permissions[section] } }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { name: form.name, permissions: form.permissions, unscoped: form.unscoped };
      if (isEdit) await api(`/roles/${initial.id}`, { method: 'PATCH', body });
      else await api('/roles', { method: 'POST', body });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tm.errorRoleGeneric);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel-form" onSubmit={onSubmit}>
      <div className="panel-form__grid">
        <label className="field" style={{ gridColumn: 'span 2' }}>
          <span>{tm.roleName}</span>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Curriculum Lead" required />
        </label>
      </div>
      <div>
        <div className="section__note" style={{ marginBottom: 8 }}>{tm.permissions}</div>
        <div className="checkbox-row">
          {SECTIONS.map((section) => (
            <label key={section} className="checkbox-chip">
              <input type="checkbox" checked={form.permissions[section]} onChange={() => toggleSection(section)} />
              {t(`nav.${section}`)}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="checkbox-chip">
          <input type="checkbox" checked={Boolean(form.unscoped)} onChange={() => setForm((f) => ({ ...f, unscoped: !f.unscoped }))} />
          {tm.fullAccess}
        </label>
        <div className="section__note" style={{ marginTop: 4 }}>{tm.fullAccessHint}</div>
      </div>
      {error && <div className="login__error">{error}</div>}
      <div className="panel-form__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
          {busy ? tm.savingRole : tm.saveRole}
        </button>
      </div>
    </form>
  );
}

function RolesPanel({ tm, t, roles, loading, error, refresh }) {
  const [formMode, setFormMode] = useState(null); // null | 'new' | roleId being edited

  async function onDelete(role) {
    if (!confirm(tm.confirmDeleteRole(role.name))) return;
    try {
      await api(`/roles/${role.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content" style={{ marginTop: 28 }}>
      <div className="section__head">
        <span className="section__title">{tm.rolesTitle}</span>
        <span className="section__note">{tm.rolesSubtitle}</span>
        <button className="btn btn--primary btn--sm" onClick={() => setFormMode(formMode === 'new' ? null : 'new')}>
          <IconPlus /> {tm.newRole}
        </button>
      </div>

      {formMode === 'new' && (
        <RoleForm
          initial={emptyRoleForm()}
          tm={tm}
          t={t}
          onCancel={() => setFormMode(null)}
          onSaved={() => { setFormMode(null); refresh(); }}
        />
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="card-grid">
        {!loading && roles.map((role) => (
          <div key={role.id} className="card" style={{ padding: 16 }}>
            {formMode === role.id ? (
              <RoleForm
                initial={{ id: role.id, name: role.name, unscoped: Boolean(role.unscoped), permissions: { ...role.permissions } }}
                tm={tm}
                t={t}
                onCancel={() => setFormMode(null)}
                onSaved={() => { setFormMode(null); refresh(); }}
              />
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div className="who">
                    <Avatar tint={tintFor(role.id)} initials={initialsFor(role.name)} />
                    <div className="who__name">{role.name}</div>
                  </div>
                  <div className="row-actions" style={{ alignItems: 'center' }}>
                    {role.locked ? (
                      <Tag scheme="neutral" title={tm.lockedRoleHint}><IconLock style={{ width: 12, height: 12 }} /> {tm.lockedRole}</Tag>
                    ) : (
                      <button className="iconbtn" title={tm.editRole} onClick={() => setFormMode(role.id)}><IconEdit /></button>
                    )}
                    <button className="iconbtn" title={tm.deleteRole} onClick={() => onDelete(role)}><IconTrash /></button>
                  </div>
                </div>
                <div className="checkbox-row" style={{ marginTop: 12 }}>
                  {role.unscoped && <Tag scheme="good" title={tm.fullAccessHint}>{tm.fullAccess}</Tag>}
                  {SECTIONS.filter((s) => role.permissions?.[s]).map((s) => (
                    <Tag key={s} scheme="accent">{t(`nav.${s}`)}</Tag>
                  ))}
                  {!role.unscoped && SECTIONS.every((s) => !role.permissions?.[s]) && <span className="section__note">—</span>}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function SipuniPanel({ tm }) {
  const sp = tm.sipuni;
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ user: '', secret: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    setLoading(true);
    try {
      setStatus(await api('/settings/sipuni'));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onSave(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      setStatus(await api('/settings/sipuni', { method: 'PUT', body: form }));
      setForm({ user: '', secret: '' });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : sp.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function onDisconnect() {
    if (!confirm(sp.confirmDisconnect)) return;
    try {
      await api('/settings/sipuni', { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content" style={{ marginTop: 28 }}>
      <div className="section__head">
        <span className="section__title">{sp.title}</span>
        <span className="section__note">{sp.subtitle}</span>
      </div>

      {!loading && status && (
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <Tag scheme={status.configured ? 'good' : 'neutral'} dot>
                {status.configured ? sp.connected : sp.notConnected}
              </Tag>
              {status.configured && status.user && (
                <div className="section__note" style={{ marginTop: 6 }}>{sp.connectedAs(status.user)}</div>
              )}
            </div>
            {status.configured && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={onDisconnect}>{sp.disconnect}</button>
            )}
          </div>
        </div>
      )}

      <form className="panel-form" onSubmit={onSave}>
        <div className="section__note" style={{ marginBottom: 8 }}>{sp.formHint}</div>
        <div className="panel-form__grid">
          <label className="field">
            <span>{sp.userLabel}</span>
            <input value={form.user} onChange={(e) => setForm({ ...form, user: e.target.value })} placeholder={sp.userPlaceholder} required />
          </label>
          <label className="field">
            <span>{sp.secretLabel}</span>
            <PasswordInput
              value={form.secret}
              onChange={(e) => setForm({ ...form, secret: e.target.value })}
              placeholder={sp.secretPlaceholder}
              required
            />
          </label>
        </div>
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
            {busy ? sp.saving : sp.save}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function Team() {
  const { user: me } = useAuth();
  const { t, tr } = useLanguage();
  const tm = tr.team;
  const { items: roles, loading: rolesLoading, error: rolesError, refresh: refreshRoles } = useApiList('/roles');
  const roleName = (id) => roles.find((r) => r.id === id)?.name || id;

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyAccountForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState('');
  const [editBusy, setEditBusy] = useState(false);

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

  function startCreate() {
    setForm({ ...emptyAccountForm, role: roles[0]?.id || '' });
    setEditingUser(null);
    setShowForm(true);
  }

  function startEdit(u) {
    setEditingUser(u);
    setEditForm({ name: u.name, email: u.email, role: u.role, password: '', sipExtension: u.sipExtension || '' });
    setEditError('');
    setShowForm(false);
  }

  async function onEditSave(e) {
    e.preventDefault();
    setEditError('');
    setEditBusy(true);
    try {
      const body = { name: editForm.name, email: editForm.email, role: editForm.role, sipExtension: editForm.sipExtension };
      if (editForm.password) body.password = editForm.password;
      await api(`/users/${editingUser.id}`, { method: 'PATCH', body });
      setEditingUser(null);
      await refresh();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : tm.errorGeneric);
    } finally {
      setEditBusy(false);
    }
  }

  async function onCreate(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api('/users', { method: 'POST', body: form });
      setForm(emptyAccountForm);
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : tm.errorGeneric);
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
    if (!confirm(tm.confirmDelete(u.name))) return;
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
        <span className="section__title">{tm.title}</span>
        <button className="btn btn--primary btn--sm" onClick={() => (showForm ? setShowForm(false) : startCreate())}>
          <IconPlus /> {tm.createAccount}
        </button>
      </div>

      {editingUser && (
        <form className="panel-form" onSubmit={onEditSave}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{tm.fullName}</span>
              <input
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>{tm.email}</span>
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>{tm.newPassword}</span>
              <PasswordInput
                value={editForm.password}
                onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                placeholder={tm.newPasswordPlaceholder}
                minLength={8}
              />
            </label>
            <label className="field">
              <span>{tm.role}</span>
              <select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{tm.sipExtension}</span>
              <input
                value={editForm.sipExtension}
                onChange={(e) => setEditForm({ ...editForm, sipExtension: e.target.value })}
                placeholder={tm.sipExtensionPlaceholder}
              />
            </label>
          </div>
          {editError && <div className="login__error">{editError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingUser(null)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={editBusy}>
              {editBusy ? t('common.saving') : t('common.saveChanges')}
            </button>
          </div>
        </form>
      )}

      {showForm && (
        <form className="panel-form" onSubmit={onCreate}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{tm.fullName}</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Jordan Reyes"
                required
              />
            </label>
            <label className="field">
              <span>{tm.email}</span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="jordan@academy.edu"
                required
              />
            </label>
            <label className="field">
              <span>{tm.tempPassword}</span>
              <PasswordInput
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                minLength={8}
                required
              />
            </label>
            <label className="field">
              <span>{tm.role}</span>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </label>
          </div>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? tm.creating : tm.createAccount}
            </button>
          </div>
        </form>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tm.colName}</th>
              <th>{tm.colEmail}</th>
              <th>{tm.colRole}</th>
              <th>{tm.colStatus}</th>
              <th>{tm.colCreated}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ color: 'var(--muted)' }}>
                  {tm.loading}
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="who">
                      <Avatar tint={tintFor(u.role)} initials={initialsFor(u.name)} />
                      <div className="who__name">
                        {u.name} {u.id === me.id && <span className="section__note">{t('common.you')}</span>}
                      </div>
                    </div>
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <select value={u.role} onChange={(e) => onRoleChange(u, e.target.value)} disabled={u.id === me.id}>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                      {!roles.some((r) => r.id === u.role) && <option value={u.role}>{roleName(u.role)}</option>}
                    </select>
                  </td>
                  <td>
                    <button
                      className="tag-btn"
                      onClick={() => onToggleActive(u)}
                      disabled={u.id === me.id}
                      title={u.active ? tm.clickToDeactivate : tm.clickToReactivate}
                    >
                      <Tag scheme={u.active ? 'good' : 'neutral'} dot>
                        {u.active ? t('common.active') : t('common.inactive')}
                      </Tag>
                    </button>
                  </td>
                  <td className="date">{new Date(u.createdAt).toLocaleDateString()}</td>
                  <td>
                    <div className="row-actions">
                      <button className="iconbtn" title={tm.editAccount} onClick={() => startEdit(u)}>
                        <IconEdit />
                      </button>
                      <button className="iconbtn" title={tm.removeAccount} onClick={() => onDelete(u)} disabled={u.id === me.id}>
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

      <RolesPanel tm={tm} t={t} roles={roles} loading={rolesLoading} error={rolesError} refresh={refreshRoles} />
      <SipuniPanel tm={tm} />
    </div>
  );
}
