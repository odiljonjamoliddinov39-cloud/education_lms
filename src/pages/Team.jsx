import { useLiveRefresh } from '../lib/dataSync.js';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import ReportSettingsBoxes from '../components/finance/ReportSettingsBoxes.jsx';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import Modal from '../components/Modal.jsx';
import { IconPlus, IconTrash, IconEdit, IconLock } from '../components/icons.jsx';

const SECTIONS = ['students', 'payments', 'schedule', 'admissions', 'groups', 'lessons', 'topics', 'lessonplans', 'homework', 'homeworkSupport', 'ratings', 'team', 'messages', 'events', 'finance'];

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

const emptyAccountForm = { name: '', email: '', password: '', role: '', teachingMode: '' };
const emptyRoleForm = () => ({ name: '', unscoped: false, permissions: Object.fromEntries(SECTIONS.map((s) => [s, false])) });

function RoleForm({ initial, onCancel, onSaved, tm, t }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isEdit = Boolean(initial.id);

  function toggleSection(section) {
    setForm((f) => {
      const on = !f.permissions[section];
      const permissions = { ...f.permissions, [section]: on };
      // Anyone who works with students gets the timetable too; it can still be unticked.
      if (section === 'students' && on && SECTIONS.includes('schedule')) permissions.schedule = true;
      return { ...f, permissions };
    });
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
        <Modal title={tm.newRole} onClose={() => setFormMode(null)}>
          <RoleForm
            initial={emptyRoleForm()}
            tm={tm}
            t={t}
            onCancel={() => setFormMode(null)}
            onSaved={() => { setFormMode(null); refresh(); }}
          />
        </Modal>
      )}

      {formMode && formMode !== 'new' && (
        <Modal title={roles.find((r) => r.id === formMode)?.name} onClose={() => setFormMode(null)}>
          <RoleForm
            initial={{ id: formMode, name: roles.find((r) => r.id === formMode)?.name, unscoped: Boolean(roles.find((r) => r.id === formMode)?.unscoped), permissions: { ...roles.find((r) => r.id === formMode)?.permissions } }}
            tm={tm}
            t={t}
            onCancel={() => setFormMode(null)}
            onSaved={() => { setFormMode(null); refresh(); }}
          />
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="card-grid">
        {!loading && roles.map((role) => (
          <div key={role.id} className="card" style={{ padding: 16 }}>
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
          </div>
        ))}
      </div>
    </div>
  );
}

function UtelPanel({ tm }) {
  const up = tm.utel;
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ domain: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loadedOnce = useRef(false);

  // Only the first load shows the loading state — refreshing after a
  // disconnect must update the status card in place, not hide it and
  // bring it back, which shifts the page under the reader.
  async function refresh() {
    if (!loadedOnce.current) setLoading(true);
    try {
      setStatus(await api('/settings/utel'));
    } catch (err) {
      setError(err.message);
    } finally {
      loadedOnce.current = true;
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
      setStatus(await api('/settings/utel', { method: 'PUT', body: form }));
      setForm({ domain: '', email: '', password: '' });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : up.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function onDisconnect() {
    if (!confirm(up.confirmDisconnect)) return;
    try {
      await api('/settings/utel', { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="content" style={{ marginTop: 28 }}>
      <div className="section__head">
        <span className="section__title">{up.title}</span>
        <span className="section__note">{up.subtitle}</span>
      </div>

      {!loading && status && (
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <Tag scheme={status.configured ? 'good' : 'neutral'} dot>
                {status.configured ? up.connected : up.notConnected}
              </Tag>
              {status.configured && status.domain && (
                <div className="section__note" style={{ marginTop: 6 }}>{up.connectedAs(status.domain)}</div>
              )}
            </div>
            {status.configured && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={onDisconnect}>{up.disconnect}</button>
            )}
          </div>
        </div>
      )}

      <form className="panel-form" onSubmit={onSave}>
        <div className="section__note" style={{ marginBottom: 8 }}>{up.formHint}</div>
        <div className="panel-form__grid">
          <label className="field">
            <span>{up.domainLabel}</span>
            <input value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} placeholder={up.domainPlaceholder} required />
          </label>
          <label className="field">
            <span>{up.emailLabel}</span>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder={up.emailPlaceholder} required />
          </label>
          <label className="field">
            <span>{up.passwordLabel}</span>
            <PasswordInput
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={up.passwordPlaceholder}
              required
            />
          </label>
        </div>
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
            {busy ? up.saving : up.save}
          </button>
        </div>
      </form>
    </div>
  );
}

function TelegramAccessPanel({ tm }) {
  const tg = tm.telegramAccess;
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sweepBusy, setSweepBusy] = useState(false);
  const [sweepMessage, setSweepMessage] = useState('');

  async function refresh() {
    setLoading(true);
    try {
      setStatus(await api('/settings/telegram-access'));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onToggle() {
    setError('');
    setBusy(true);
    try {
      const next = await api('/settings/telegram-access', { method: 'PUT', body: { enabled: !status.enabled } });
      setStatus((prev) => ({ ...prev, ...next }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tg.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function onRunSweep() {
    setSweepMessage('');
    setSweepBusy(true);
    try {
      await api('/settings/telegram-access/run-sweep', { method: 'POST' });
      setSweepMessage(tg.sweepRanOk);
    } catch (err) {
      setSweepMessage(err instanceof ApiError ? err.message : tg.errorGeneric);
    } finally {
      setSweepBusy(false);
    }
  }

  return (
    <div className="content" style={{ marginTop: 28 }}>
      <div className="section__head">
        <span className="section__title">{tg.title}</span>
        <span className="section__note">{tg.subtitle}</span>
      </div>

      {!loading && status && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <Tag scheme={status.enabled ? 'good' : 'neutral'} dot>{status.enabled ? tg.on : tg.off}</Tag>
              <div className="section__note" style={{ marginTop: 6 }}>{tg.graceDaysNote(status.graceDays)}</div>
            </div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={onToggle} disabled={busy}>
              {busy ? tg.saving : status.enabled ? tg.turnOff : tg.turnOn}
            </button>
          </div>
          {!status.enabled && <div className="section__note" style={{ marginTop: 10 }}>{tg.offHint}</div>}
          {error && <div className="login__error" style={{ marginTop: 10 }}>{error}</div>}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <div className="section__note">{tg.sweepHint}</div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={onRunSweep} disabled={sweepBusy}>
              {sweepBusy ? tg.saving : tg.runSweepNow}
            </button>
          </div>
          {sweepMessage && <div className="section__note" style={{ marginTop: 8 }}>{sweepMessage}</div>}
        </div>
      )}
    </div>
  );
}

function TeamInner() {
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
  const loadedOnce = useRef(false);

  // Only the first load shows the loading state — creating an account,
  // saving an edit, or changing someone's role all call refresh(), and
  // re-showing "Loading accounts…" each time would swap the whole table
  // out and scroll the page back to the top on every edit.
  async function refresh(opts) {
    const background = Boolean(opts && opts.background);
    if (!loadedOnce.current && !background) setLoading(true);
    try {
      const { users } = await api('/users');
      setUsers(users);
      setError('');
    } catch (err) {
      if (!background) setError(err.message);
    } finally {
      loadedOnce.current = true;
      setLoading(false);
    }
  }
  useLiveRefresh(refresh);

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
    setEditForm({ name: u.name, email: u.email, role: u.role, teachingMode: u.teachingMode || '', password: '', sipExtension: u.sipExtension || '', sipPassword: '' });
    setEditError('');
    setShowForm(false);
  }

  async function onEditSave(e) {
    e.preventDefault();
    setEditError('');
    setEditBusy(true);
    try {
      const body = { name: editForm.name, email: editForm.email, role: editForm.role, teachingMode: editForm.teachingMode, sipExtension: editForm.sipExtension };
      if (editForm.password) body.password = editForm.password;
      if (editForm.sipPassword) body.sipPassword = editForm.sipPassword;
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
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <BackupButton />
          <button className="btn btn--primary btn--sm" onClick={() => (showForm ? setShowForm(false) : startCreate())}>
            <IconPlus /> {tm.createAccount}
          </button>
        </div>
      </div>

      {editingUser && (
        <Modal title={editForm.name} onClose={() => setEditingUser(null)}>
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
              <span>{tr.schedule.teachersPanel.title}: {tr.schedule.modes.online} / {tr.schedule.modes.offline}</span>
              <select value={editForm.teachingMode || ''} onChange={(e) => setEditForm({ ...editForm, teachingMode: e.target.value })}>
                <option value="">{tr.schedule.teachersPanel.none}</option>
                <option value="online">{tr.schedule.teachersPanel.online}</option>
                <option value="offline">{tr.schedule.teachersPanel.offline}</option>
                <option value="both">{tr.schedule.teachersPanel.both}</option>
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
            <label className="field">
              <span>{tm.sipPassword}</span>
              <PasswordInput
                value={editForm.sipPassword}
                onChange={(e) => setEditForm({ ...editForm, sipPassword: e.target.value })}
                placeholder={tm.sipPasswordPlaceholder}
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
        </Modal>
      )}

      {showForm && (
        <Modal title={tm.createAccount} onClose={() => setShowForm(false)}>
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
            <label className="field">
              <span>{tr.schedule.teachersPanel.title}: {tr.schedule.modes.online} / {tr.schedule.modes.offline}</span>
              <select value={form.teachingMode || ''} onChange={(e) => setForm({ ...form, teachingMode: e.target.value })}>
                <option value="">{tr.schedule.teachersPanel.none}</option>
                <option value="online">{tr.schedule.teachersPanel.online}</option>
                <option value="offline">{tr.schedule.teachersPanel.offline}</option>
                <option value="both">{tr.schedule.teachersPanel.both}</option>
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
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="table-wrap">
        <table className="table-cards">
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
                  <td className="cell--full">
                    <div className="who">
                      <Avatar tint={tintFor(u.role)} initials={initialsFor(u.name)} />
                      <div className="who__name">
                        {u.name} {u.id === me.id && <span className="section__note">{t('common.you')}</span>}
                      </div>
                    </div>
                  </td>
                  <td className="cell--full" data-label={tm.colEmail} style={{ overflowWrap: 'anywhere' }}>{u.email}</td>
                  <td data-label={tm.colRole}>
                    <select value={u.role} onChange={(e) => onRoleChange(u, e.target.value)} disabled={u.id === me.id}>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                      {!roles.some((r) => r.id === u.role) && <option value={u.role}>{roleName(u.role)}</option>}
                    </select>
                  </td>
                  <td data-label={tm.colStatus}>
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
                  <td className="date" data-label={tm.colCreated}>{new Date(u.createdAt).toLocaleDateString()}</td>
                  <td className="cell--full">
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
      <UtelPanel tm={tm} />
      <TelegramAccessPanel tm={tm} />
    </div>
  );
}

// The Administrator's full backup: all the system's data in one file (.dt, a .tar.gz inside).
function BackupButton() {
  const { user } = useAuth();
  const { tr } = useLanguage();
  const b = tr.dash.backup;
  const [busy, setBusy] = useState(false);
  if (user?.role !== 'administrator') return null;
  async function run() {
    const withUploads = confirm(b.askUploads);
    if (!confirm(b.warn)) return;
    setBusy(true);
    try { await downloadFile(`/admin/backup${withUploads ? '?uploads=1' : ''}`, `toshqondiy-backup-${new Date().toISOString().slice(0, 10)}.dt`); }
    catch (err) { alert(err.message); } finally { setBusy(false); }
  }
  return <button type="button" className="btn btn--ghost btn--sm" data-testid="backup-button" onClick={run} disabled={busy}>{busy ? b.busy : b.button}</button>;
}

export default function Team() {
  return (
    <>
      <ReportSettingsBoxes />
      <TeamInner />
    </>
  );
}
