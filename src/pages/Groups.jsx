import { useEffect, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import { IconPlus, IconEdit, IconTrash, IconSheet } from '../components/icons.jsx';
import { LEVELS, levelOf } from '../lib/levels.js';
import Switch from '../components/Switch.jsx';
import DatePicker, { formatDay } from '../components/DatePicker.jsx';
import AttendanceModal from '../components/AttendanceModal.jsx';
import AssistantModal from '../components/AssistantModal.jsx';

const DAY_CODES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// A lesson can sit on one day (placed from the timetable board) up to every day.
const MIN_SESSION_DAYS = 1;
const MAX_SESSION_DAYS = 7;
const emptySession = () => ({ days: [], time: '', room: '' });
const emptyForm = () => ({ name: '', level: '', mode: 'offline', tgChatId: '', teacherIds: [], supportTeacherIds: [], sessions: [emptySession()], baseId: null, enabled: true, activeFrom: '', activeTo: '' });
const norm = (s) => String(s || '').trim().toLowerCase();
// The level is part of an auto-built base's name already; add it only when it is not.
const baseLabel = (b) => (norm(b.name).includes(norm(b.level)) ? b.name : `${b.name} · ${b.level}`);

// Older records may still carry a single `day` string from before
// multi-day sessions — normalize those into the `days` array shape.
function normalizeSession(s) {
  if (Array.isArray(s.days)) return { days: s.days, time: s.time, room: s.room };
  return { days: s.day ? [s.day] : [], time: s.time, room: s.room };
}
function sessionDays(s) {
  return Array.isArray(s.days) ? s.days : s.day ? [s.day] : [];
}

export default function Groups({ initialHighlightId, onConsumeInitialHighlight }) {
  const { role } = useAuth();
  const { t, tr, lang } = useLanguage();
  const gr = { ...tr.groups, baseUi: tr.bases };
  const canEdit = Boolean(role?.permissions?.groups);
  const canAttend = Boolean(role?.permissions?.lessons);
  // The Groups page also lists switched-off groups, so they can be switched back on.
  const { items: groups, loading, error, refresh } = useApiList('/groups?includeInactive=1');
  const { items: teachers } = useApiList('/teachers');
  const { items: bases, refresh: refreshBases } = useApiList('/lesson-bases');
  const [pinFor, setPinFor] = useState(null); // group being given a base
  const [pinBaseId, setPinBaseId] = useState('');
  const [baseBusyId, setBaseBusyId] = useState(null);

  const [attGroup, setAttGroup] = useState(null);
  const [asstGroup, setAsstGroup] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [tgBusyId, setTgBusyId] = useState(null);

  async function onExport() {
    setExporting(true);
    try {
      await downloadFile('/groups/export', 'groups.xlsx');
    } catch (err) {
      alert(err instanceof ApiError ? err.message : t('common.exportError'));
    } finally {
      setExporting(false);
    }
  }

  // Arriving from the topbar search briefly flashes and scrolls to the
  // matched group's card once the list has actually loaded.
  const [highlightId, setHighlightId] = useState(null);
  // Online / offline filter, like the one on the timetable (plus "All").
  const [modeFilter, setModeFilter] = useState('all');
  useEffect(() => {
    if (!initialHighlightId || loading) return;
    setHighlightId(initialHighlightId);
    setModeFilter('all'); // the group being looked for must not be filtered away
    setTimeout(() => document.querySelector(`[data-group-id="${initialHighlightId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    onConsumeInitialHighlight?.();
    const timer = setTimeout(() => setHighlightId(null), 1800);
    return () => clearTimeout(timer);
  }, [initialHighlightId, loading, onConsumeInitialHighlight]);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError('');
    setShowForm(true);
  }

  // Bases that fit this level and teacher come first; when exactly one fits
  // it is offered by default (the person can still pick none).
  function rankedBases(level, teacherIds) {
    const score = (b) => (norm(b.level) === norm(level) && level ? 2 : 0) + ((teacherIds || []).includes(b.teacherId) && b.teacherId ? 1 : 0);
    return [...bases].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name)).map((b) => ({ ...b, score: score(b) }));
  }
  const formBases = rankedBases(form.level, form.teacherIds);
  const perfect = formBases.filter((b) => b.score === 3);
  const suggestedId = perfect.length === 1 ? perfect[0].id : '';
  const chosenBaseId = form.baseId === null ? suggestedId : form.baseId;

  async function onPinBase(e) {
    e.preventDefault();
    if (!pinBaseId) return;
    setBaseBusyId(pinFor.id);
    try {
      const res = await api(`/groups/${pinFor.id}/base`, { method: 'POST', body: { baseId: pinBaseId } });
      setPinFor(null);
      alert(gr.baseUi.synced(res.added));
      await refresh();
      await refreshBases();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : gr.errorGeneric);
    } finally {
      setBaseBusyId(null);
    }
  }
  async function onSyncBase(g) {
    setBaseBusyId(g.id);
    try {
      const res = await api(`/groups/${g.id}/base`, { method: 'POST', body: {} });
      alert(gr.baseUi.synced(res.added));
      await refreshBases();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : gr.errorGeneric);
    } finally {
      setBaseBusyId(null);
    }
  }
  async function onUnpinBase(g) {
    if (!confirm(gr.baseUi.confirmUnpin)) return;
    setBaseBusyId(g.id);
    try {
      await api(`/groups/${g.id}/base`, { method: 'DELETE' });
      await refresh();
      await refreshBases();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : gr.errorGeneric);
    } finally {
      setBaseBusyId(null);
    }
  }

  function startEdit(g) {
    setEditingId(g.id);
    setForm({
      name: g.name,
      // "a0" or "A1 evening" from before the dropdown map to their level; anything else stays as it was.
      level: levelOf(g.level) || g.level,
      mode: g.mode === 'online' ? 'online' : 'offline',
      tgChatId: g.tgChatId || '',
      teacherIds: g.teacherIds || [],
      supportTeacherIds: g.supportTeacherIds || [],
      sessions: (g.sessions.length ? g.sessions : [emptySession()]).map(normalizeSession),
      baseId: null,
      enabled: g.enabled !== false,
      activeFrom: g.activeFrom || '',
      activeTo: g.activeTo || '',
    });
    setFormError('');
    setShowForm(true);
  }

  function updateSession(idx, patch) {
    setForm((f) => ({ ...f, sessions: f.sessions.map((s, i) => (i === idx ? { ...s, ...patch } : s)) }));
  }
  function toggleSessionDay(idx, day) {
    setForm((f) => ({
      ...f,
      sessions: f.sessions.map((s, i) => {
        if (i !== idx) return s;
        if (s.days.includes(day)) return { ...s, days: s.days.filter((d) => d !== day) };
        if (s.days.length >= MAX_SESSION_DAYS) return s;
        return { ...s, days: [...s.days, day] };
      }),
    }));
  }
  function toggleTeacher(id) {
    setForm((f) => ({
      ...f,
      teacherIds: f.teacherIds.includes(id) ? f.teacherIds.filter((t) => t !== id) : [...f.teacherIds, id],
      supportTeacherIds: (f.supportTeacherIds || []).filter((t) => t !== id), // a newly added or removed person starts as a main teacher
    }));
  }
  function toggleSupport(id) {
    setForm((f) => {
      const on = (f.supportTeacherIds || []).includes(id);
      return { ...f, supportTeacherIds: on ? f.supportTeacherIds.filter((t) => t !== id) : [...(f.supportTeacherIds || []), id] };
    });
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
    // The ticked days are what the payments calendar marks automatically, so a
    // session is kept for its days alone: online groups have no room, and some
    // groups have no fixed time yet. Only rows with nothing in them are dropped.
    const filled = form.sessions.filter((s) => s.days.length || s.time || s.room);
    const outOfRange = filled.some((s) => s.days.length < MIN_SESSION_DAYS || s.days.length > MAX_SESSION_DAYS);
    if (outOfRange) {
      setFormError(gr.errorDaysRange);
      return;
    }
    setBusy(true);
    try {
      const { baseId: _ignored, ...rest } = form;
      const body = { ...rest, sessions: filled };
      if (editingId) await api(`/groups/${editingId}`, { method: 'PATCH', body });
      else await api('/groups', { method: 'POST', body: { ...body, baseId: chosenBaseId || undefined } });
      setShowForm(false);
      await refresh();
      await refreshBases();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : gr.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  const [switchBusyId, setSwitchBusyId] = useState(null);
  async function onSwitch(g, on) {
    if (!on && !confirm(tr.activity.confirmOff(g.name))) return;
    setSwitchBusyId(g.id);
    try {
      await api(`/groups/${g.id}`, { method: 'PATCH', body: { enabled: on } });
      await refresh();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : tr.activity.errorGeneric);
    } finally {
      setSwitchBusyId(null);
    }
  }
  // "Switched off" / "Starts 1 Dec 2026" / "Ended 31 Mar 2027", or the dates it is active between.
  function activityText(g) {
    const a = tr.activity;
    if (!g.isActive) {
      if (g.inactiveReason === 'not_started') return a.reasons.not_started(formatDay(g.activeFrom, lang));
      if (g.inactiveReason === 'ended') return a.reasons.ended(formatDay(g.activeTo, lang));
      return a.reasons.off;
    }
    return g.activeFrom || g.activeTo ? a.range(g.activeFrom ? formatDay(g.activeFrom, lang) : '', g.activeTo ? formatDay(g.activeTo, lang) : '') : '';
  }

  async function onDelete(g) {
    if (!confirm(gr.confirmDelete(g.name))) return;
    try {
      await api(`/groups/${g.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function onGenerateInviteLink(g) {
    setTgBusyId(g.id);
    try {
      await api(`/groups/${g.id}/tg-invite-link`, { method: 'POST' });
      await refresh();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : gr.tgErrorGeneric);
    } finally {
      setTgBusyId(null);
    }
  }

  async function onCopyInviteLink(link) {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Clipboard API can be unavailable (permissions, non-secure context)
      // — the link text is still visible and selectable either way.
    }
  }

  async function onPostOnboardingMessage(g) {
    const deadline = prompt(gr.onboardingDeadlinePrompt);
    if (!deadline) return;
    setTgBusyId(g.id);
    try {
      await api(`/groups/${g.id}/tg-onboarding-message`, { method: 'POST', body: { deadline } });
      alert(gr.onboardingPosted);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : gr.tgErrorGeneric);
    } finally {
      setTgBusyId(null);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{gr.activeGroups}</span>
        <button className="btn btn--ghost btn--sm" onClick={onExport} disabled={exporting}>
          <IconSheet /> {exporting ? t('common.exporting') : t('common.exportXlsx')}
        </button>
        {canEdit ? (
          <button className="btn btn--primary btn--sm" onClick={startCreate}>
            <IconPlus /> {gr.createGroup}
          </button>
        ) : (
          <span className="section__note">{gr.groupsCount(groups.length)}</span>
        )}
      </div>

      <div className="filters" role="tablist" data-testid="group-mode-filter">
        {[['all', tr.students.filterAll, groups.length], ['online', gr.modeOnline, groups.filter((g) => g.mode === 'online').length], ['offline', gr.modeOffline, groups.filter((g) => g.mode !== 'online').length]].map(([key, label, n]) => (
          <button key={key} type="button" role="tab" aria-selected={modeFilter === key} className="filter" data-testid={`group-mode-${key}`} data-active={modeFilter === key} onClick={() => setModeFilter(key)}>
            {label} · {n}
          </button>
        ))}
      </div>

      {asstGroup && <AssistantModal group={asstGroup} canAssign={canEdit} onClose={() => setAsstGroup(null)} onChanged={refresh} />}
      {attGroup && <AttendanceModal group={attGroup} onClose={() => setAttGroup(null)} onChanged={refresh} />}

      {showForm && (
        <Modal title={editingId ? form.name : gr.createGroup} onClose={() => setShowForm(false)}>
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{gr.groupName}</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Orbital Mechanics" required />
            </label>
            <label className="field">
              <span>{gr.level}</span>
              <select data-testid="group-level" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} required>
                <option value="" disabled>{tr.bases.selectLevel}</option>
                {form.level && !LEVELS.includes(form.level) && <option value={form.level}>{form.level} ({tr.bases.legacyLevel})</option>}
                {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
          </div>

          <div className="field">
            <span>{gr.mode}</span>
            <div className="checkbox-row">
              <label className="checkbox-chip">
                <input
                  type="radio"
                  name="group-mode"
                  checked={form.mode === 'offline'}
                  onChange={() => setForm({ ...form, mode: 'offline', tgChatId: '' })}
                />
                {gr.modeOffline}
              </label>
              <label className="checkbox-chip">
                <input
                  type="radio"
                  name="group-mode"
                  checked={form.mode === 'online'}
                  onChange={() => setForm({ ...form, mode: 'online' })}
                />
                {gr.modeOnline}
              </label>
            </div>
          </div>

          {form.mode === 'online' && (
            <label className="field">
              <span>{gr.tgChatId}</span>
              <input
                value={form.tgChatId}
                onChange={(e) => setForm({ ...form, tgChatId: e.target.value })}
                placeholder="-1001234567890"
              />
              <span className="section__note">{gr.tgChatIdHint}</span>
            </label>
          )}

          <div className="field">
            <span>{gr.instructor}</span>
            <div className="checkbox-row">
              {teachers.map((teacher) => (
                <span key={teacher.id} className="teacher-pick">
                  <label className="checkbox-chip">
                    <input
                      type="checkbox"
                      checked={form.teacherIds.includes(teacher.id)}
                      onChange={() => toggleTeacher(teacher.id)}
                    />
                    {teacher.name}
                  </label>
                  {form.teacherIds.includes(teacher.id) && (
                    <label className="checkbox-chip teacher-pick__support" title={gr.supportHint}>
                      <input
                        type="checkbox"
                        data-testid={`support-${teacher.id}`}
                        checked={(form.supportTeacherIds || []).includes(teacher.id)}
                        onChange={() => toggleSupport(teacher.id)}
                      />
                      {gr.supportLabel}
                    </label>
                  )}
                </span>
              ))}
              {teachers.length === 0 && <span className="section__note">{gr.noTeachers}</span>}
            </div>
          </div>

          {!editingId && (
            <label className="field">
              <span>{gr.baseUi.baseField}</span>
              <select data-testid="group-base" value={chosenBaseId} onChange={(e) => setForm({ ...form, baseId: e.target.value })}>
                <option value="">{gr.baseUi.baseNone}</option>
                {formBases.map((b) => (
                  <option key={b.id} value={b.id}>
                    {baseLabel(b)} · {gr.baseUi.lessonsCount(b.lessonCount)}{b.id === suggestedId ? ` · ${gr.baseUi.baseSuggested}` : ''}
                  </option>
                ))}
              </select>
              <span className="section__note">{gr.baseUi.baseHint}</span>
            </label>
          )}

          <div className="field" data-testid="activity-section">
            <span>{tr.activity.section}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Switch testId="form-switch" checked={form.enabled} label={tr.activity.switchLabel} onChange={(on) => setForm({ ...form, enabled: on })} />
              <b>{form.enabled ? tr.activity.on : tr.activity.off}</b>
            </div>
            <div className="panel-form__grid">
              <div style={{ gridColumn: 'span 2' }}>
                <DatePicker testId="dp-from" label={tr.activity.from} value={form.activeFrom} onChange={(d) => setForm((f) => ({ ...f, activeFrom: d, activeTo: d && f.activeTo && f.activeTo < d ? d : f.activeTo }))} />
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <DatePicker testId="dp-to" label={tr.activity.until} value={form.activeTo} min={form.activeFrom || undefined} onChange={(d) => setForm((f) => ({ ...f, activeTo: d }))} />
              </div>
            </div>
            <span className="section__note">{tr.activity.hint}</span>
          </div>

          <div className="field">
            <span>{gr.weeklySessions}</span>
            {form.sessions.map((s, i) => (
              <div className="session-row" key={i}>
                <div className="checkbox-row">
                  {DAY_CODES.map((d) => {
                    const checked = s.days.includes(d);
                    return (
                      <label key={d} className="checkbox-chip">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && s.days.length >= MAX_SESSION_DAYS}
                          onChange={() => toggleSessionDay(i, d)}
                        />
                        {gr.days[d]}
                      </label>
                    );
                  })}
                  <span className="section__note">{gr.daysRangeHint}</span>
                </div>
                <div className="session-row__fields">
                  <input value={s.time} onChange={(e) => updateSession(i, { time: e.target.value })} placeholder="16:00–17:30" />
                  <input value={s.room} onChange={(e) => updateSession(i, { room: e.target.value })} placeholder="Room B2" />
                  <button type="button" className="iconbtn" onClick={() => removeSession(i)} title={gr.removeSession}>
                    <IconTrash />
                  </button>
                </div>
              </div>
            ))}
            <button type="button" className="btn btn--ghost btn--sm" onClick={addSession} style={{ alignSelf: 'flex-start' }}>
              <IconPlus /> {gr.addSession}
            </button>
          </div>

          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? t('common.saving') : editingId ? t('common.saveChanges') : gr.createGroup}
            </button>
          </div>
        </form>
        </Modal>
      )}

      {pinFor && (
        <Modal title={gr.baseUi.pinTitle(pinFor.name)} onClose={() => setPinFor(null)}>
          <form className="panel-form" onSubmit={onPinBase}>
            {bases.length === 0 ? (
              <p className="section__note">{gr.baseUi.noBasesToPin}</p>
            ) : (
              <label className="field">
                <span>{gr.baseUi.baseField}</span>
                <select data-testid="pin-base" value={pinBaseId} onChange={(e) => setPinBaseId(e.target.value)} required>
                  <option value="" disabled>—</option>
                  {rankedBases(pinFor.level, pinFor.teacherIds).map((b) => (
                    <option key={b.id} value={b.id}>{baseLabel(b)} · {gr.baseUi.lessonsCount(b.lessonCount)}</option>
                  ))}
                </select>
                <span className="section__note">{gr.baseUi.baseHint}</span>
              </label>
            )}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPinFor(null)}>{t('common.cancel')}</button>
              <button type="submit" className="btn btn--primary btn--sm" data-testid="pin-base-confirm" disabled={!pinBaseId || baseBusyId === pinFor.id}>{gr.baseUi.pin}</button>
            </div>
          </form>
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}
      {loading ? (
        <p className="section__note">{gr.loading}</p>
      ) : (
        <div className="card-grid">
          {groups.filter((g) => modeFilter === 'all' || (modeFilter === 'online') === (g.mode === 'online')).map((g) => (
            <div className={`group-card${highlightId === g.id ? ' search-highlight' : ''}`} data-group-id={g.id} data-inactive={g.isActive === false} key={g.id}>
              <div className="group-card__head">
                <div>
                  <div className="group-card__name">{g.name}</div>
                  <div className="group-card__meta" style={{ marginTop: 4 }}>
                    {g.teacherNames && g.teacherNames.length
                      ? <>{(g.mainNames || g.teacherNames).join(', ')}{g.supportNames && g.supportNames.length > 0 && <span data-testid="group-support-names">{(g.mainNames || []).length ? ' · ' : ''}{gr.supportLabel}: {g.supportNames.join(', ')}</span>}</>
                      : gr.noTeachers}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Tag scheme="accent">{g.level}</Tag>
                  <Tag scheme={g.mode === 'online' ? 'good' : 'neutral'} dot>{g.mode === 'online' ? gr.modeOnline : gr.modeOffline}</Tag>
                  {canEdit && (
                    <>
                      <button className="iconbtn" title={t('common.edit')} onClick={() => startEdit(g)}><IconEdit /></button>
                      <button className="iconbtn" title={t('common.delete')} onClick={() => onDelete(g)}><IconTrash /></button>
                    </>
                  )}
                </div>
              </div>
              {g.isActive !== false && <div className="group-card__meta">{g.studentCount} {g.studentCount === 1 ? gr.student : gr.students}{g.trialCount > 0 && <> · <span data-testid="trial-count">{g.trialCount} {tr.archive.trialTag}</span></>}</div>}
              <div className="group-card__activity" data-testid="group-activity">
                {canEdit && <Switch testId="card-switch" checked={g.isActive !== false} disabled={switchBusyId === g.id} label={tr.activity.switchLabel} onChange={(on) => onSwitch(g, on)} />}
                <Tag scheme={g.isActive === false ? 'bad' : 'good'} dot>{g.isActive === false ? tr.activity.off : tr.activity.on}</Tag>
                {activityText(g) && <span className="section__note" data-testid="activity-text">{activityText(g)}</span>}
                {g.isActive === false && <span className="section__note" style={{ flexBasis: '100%' }}>{tr.activity.hiddenNote}</span>}
              </div>
              {canAttend && g.isActive !== false && (
                <div className="group-card__att">
                  <button type="button" className="btn btn--ghost btn--sm" data-testid="group-attendance" onClick={() => setAttGroup(g)}>
                    {tr.attendance.button}{g.missedDays > 0 && <span className="att-badge" data-testid="att-badge">{g.missedDays}</span>}
                  </button>
                  {(canEdit || g.assistant) && <button type="button" className="btn btn--ghost btn--sm" data-testid="group-assistant" onClick={() => setAsstGroup(g)}>{tr.assistant.button}{g.assistantName ? ` · ${g.assistantName}` : ''}{g.assistantMissed > 0 && <span className="att-badge" data-testid="asst-badge">{g.assistantMissed}</span>}</button>}
                </div>
              )}
              <ul className="timetable">
                {g.sessions.map((s, i) => (
                  <li key={i}>
                    <span className="day">{sessionDays(s).map((d) => gr.days[d] || d).join(', ')}</span>
                    <span className="time">{s.time}</span>
                    <span className="room">{s.room}</span>
                  </li>
                ))}
                {g.sessions.length === 0 && <li className="section__note">{gr.noSessions}</li>}
              </ul>

              {canEdit && (
                <div className="group-card__base" data-testid="group-base-row">
                  {g.baseId && bases.some((b) => b.id === g.baseId) ? (
                    <>
                      <Tag scheme="good">{gr.baseUi.baseTag(bases.find((b) => b.id === g.baseId).name)}</Tag>
                      <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn--ghost btn--sm" disabled={baseBusyId === g.id} onClick={() => onSyncBase(g)}>{gr.baseUi.syncBase}</button>
                        <button type="button" className="btn btn--ghost btn--sm" disabled={baseBusyId === g.id} onClick={() => onUnpinBase(g)}>{gr.baseUi.unpin}</button>
                      </div>
                    </>
                  ) : (
                    <button type="button" className="btn btn--ghost btn--sm" data-testid="group-pin-base" onClick={() => { setPinBaseId(''); setPinFor(g); }}>{gr.baseUi.pinBase}</button>
                  )}
                </div>
              )}

              {canEdit && g.mode === 'online' && g.tgChatId && (
                <div className="group-card__tg">
                  <span className="section__note mono">{gr.tgChatId}: {g.tgChatId}</span>
                  <div className="row-actions" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={tgBusyId === g.id}
                      onClick={() => onGenerateInviteLink(g)}
                    >
                      {g.tgInviteLink ? gr.regenerateInviteLink : gr.generateInviteLink}
                    </button>
                    {g.tgInviteLink && (
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => onCopyInviteLink(g.tgInviteLink)}>
                        {gr.copyLink}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={tgBusyId === g.id}
                      onClick={() => onPostOnboardingMessage(g)}
                    >
                      {gr.postOnboarding}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
