import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useWebphone } from '../telephony/WebphoneContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import CashModal from '../components/CashModal.jsx';
import DatePicker from '../components/DatePicker.jsx';
import ContinueModal from '../components/ContinueModal.jsx';
import ArchiveModal from '../components/ArchiveModal.jsx';
import { usePaymentInfo } from '../hooks/usePayments.js';
import CalendarModal from '../components/CalendarModal.jsx';
import StudentCardModal from '../components/StudentCardModal.jsx';
import { fmtMoney, monthName, weekdayLabels, thisMonth, thisDate } from '../lib/money.js';
import { IconArchive, IconCalendar, IconPlus, IconEdit, IconTrash, IconLink, IconSheet, IconPhone, IconMessage, IconSend, IconCheckCircle, IconX } from '../components/icons.jsx';

function initialsFor(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}
function tintFor(id) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % 4;
  return hash + 1;
}

const CURRENCIES = ['UZS', 'USD', 'RUB'];

const emptyForm = {
  name: '', groupId: '', paymentStatus: 'pending', amountDue: '', discount: '', currency: 'UZS', dueDate: '', receiptUrl: '',
  parentPhone: '', lastContact: '', isTrial: false, studyStatus: 'learning', breakSince: '',
};

// Creates or resets the email/password this student uses to sign in to
// the Telegram Mini App outside of the Telegram self-registration flow —
// the one capability the old Parents page's login panel still needed to
// cover once parent accounts were removed.
function StudentLoginPanel({ student, lg, onClose, onRefresh }) {
  const linkedEmail = student.studentEmail;
  const [email, setEmail] = useState(linkedEmail || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function submit() {
    setError('');
    setBusy(true);
    setResult(null);
    try {
      const res = await api(`/students/${student.id}/student-login`, { method: 'POST', body: { email } });
      setResult(res);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : lg.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`${lg.title} — ${student.name}`} onClose={onClose}>
      <div className="panel-form">
        <div className="section__note">{lg.subtitle}</div>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Tag scheme={linkedEmail ? 'good' : 'neutral'}>{linkedEmail ? lg.linked : lg.notLinked}</Tag>
          <Tag scheme={student.studentTelegramLinked ? 'good' : 'neutral'}>{student.studentTelegramLinked ? lg.telegramLinked : lg.telegramNotLinked}</Tag>
        </span>
        <label className="field">
          <span>{lg.emailLabel}</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={lg.emailPlaceholder} required />
        </label>
        {result?.password && (
          <>
            <div className="code-hint mono">{result.email} — {result.password}</div>
            <div className="section__note">{lg.passwordHint}</div>
          </>
        )}
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{lg.close}</button>
          <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={submit}>
            {busy ? lg.creating : (linkedEmail ? lg.resetPassword : lg.createLogin)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function Students({ initialFilter, onConsumeInitialFilter, initialAction, onConsumeInitialAction, initialHighlightId, onConsumeInitialHighlight, openConversation }) {
  const { role } = useAuth();
  const canExport = Boolean(role?.permissions?.students);
  const canMessage = Boolean(role?.permissions?.messages);
  const canAdmit = Boolean(role?.permissions?.admissions);
  const { t, tr } = useLanguage();
  const st = tr.students;
  const fl = tr.fields;
  const gr = tr.groups;
  const { startCall } = useWebphone();
  // New accounting (tariffs + cash book) shows next to the original columns
  // only when an admin switched the payment mode to it; the original student
  // fields are never changed by either mode.
  const canPay = Boolean(role?.permissions?.payments);
  const pay = usePaymentInfo(canPay);
  const newMode = canPay && pay.settings?.mode === 'new';
  const [payForId, setPayForId] = useState(null);
  const [archiveFor, setArchiveFor] = useState(null);
  const [continueFor, setContinueFor] = useState(null);
  const ch = tr.trialChain;
  const [calGroup, setCalGroup] = useState(null);
  const ar = tr.archive;
  const pp = tr.payments;
  const sy = tr.study;
  const { lang } = useLanguage();
  const account = (s) => (newMode ? pay.accounts[s.id] : undefined);
  async function switchMode(mode) {
    try { await api('/payments/settings', { method: 'PUT', body: { mode } }); await pay.refresh(); }
    catch (err) { alert(err instanceof ApiError ? err.message : pp.errorGeneric); }
  }
  const statusTag = { paid: ['good', st.statusPaid], pending: ['warn', st.statusPending], overdue: ['bad', st.statusOverdue] };
  const FILTERS = [
    { key: 'all', label: st.filterAll },
    { key: 'paid', label: st.filterPaid },
    { key: 'pending', label: st.filterPending },
    { key: 'overdue', label: st.filterOverdue },
    { key: 'outstanding', label: st.filterOutstanding },
    { key: 'break', label: sy.filter },
    { key: 'trial', label: ar.filterTrial },
    { key: 'archive', label: ar.filterArchive },
  ];

  const { items: students, loading, error, refresh } = useApiList('/students?includeArchived=1');
  const { items: groups } = useApiList('/groups');
  const [filter, setFilter] = useState('all');

  // Arriving from an Overview stat tile (e.g. "Overdue") pre-selects that
  // filter instead of landing on the unfiltered list.
  useEffect(() => {
    if (!initialFilter) return;
    setFilter(initialFilter);
    onConsumeInitialFilter?.();
  }, [initialFilter, onConsumeInitialFilter]);

  // The top bar's "Add student" opens the add form, once the groups are there to choose from.
  const [pendingAdd, setPendingAdd] = useState(false);
  useEffect(() => {
    if (initialAction !== 'add') return;
    setPendingAdd(true);
    onConsumeInitialAction?.();
  }, [initialAction, onConsumeInitialAction]);
  useEffect(() => {
    if (pendingAdd && groups.length > 0) { setPendingAdd(false); startCreate(); }
  }, [pendingAdd, groups]); // eslint-disable-line react-hooks/exhaustive-deps

  // Arriving from the topbar search briefly flashes and scrolls to the
  // matched student's row once the list has actually loaded.
  const [highlightId, setHighlightId] = useState(null);
  useEffect(() => {
    if (!initialHighlightId || loading) return;
    setHighlightId(initialHighlightId);
    document.querySelector(`[data-row-id="${initialHighlightId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    onConsumeInitialHighlight?.();
    const timer = setTimeout(() => setHighlightId(null), 1800);
    return () => clearTimeout(timer);
  }, [initialHighlightId, loading, onConsumeInitialHighlight]);

  const [showForm, setShowForm] = useState(false);
  const origForm = useRef(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loginPanelId, setLoginPanelId] = useState(null);
  const [cardId, setCardId] = useState(null);
  const [messagingId, setMessagingId] = useState(null);

  async function onExport() {
    setExporting(true);
    try {
      await downloadFile('/students/export', 'students.xlsx');
    } catch (err) {
      alert(err instanceof ApiError ? err.message : t('common.exportError'));
    } finally {
      setExporting(false);
    }
  }

  // The main list holds only main-roster students. Probniy (testing) and
  // archived students stay out of it until their own filter is clicked.
  const isArchivedS = (s) => s.status === 'archived';
  const isBreakS = (s) => s.studyStatus === 'break';
  const mainList = useMemo(() => students.filter((s) => !isArchivedS(s) && !s.isTrial), [students]);
  const trialList = useMemo(() => students.filter((s) => !isArchivedS(s) && s.isTrial), [students]);
  const archiveList = useMemo(() => students.filter(isArchivedS), [students]);
  // In the new view a student counts by the status worked out from their
  // payment date; in the old view by the original status field.
  const payStatus = (s) => {
    if (isBreakS(s)) return 'break';
    const a = account(s);
    if (!a) return s.paymentStatus;
    return a.status === 'advance' ? 'paid' : a.status === 'undetermined' ? 'unknown' : a.status;
  };
  const counts = useMemo(() => {
    const c = { all: mainList.length, paid: 0, pending: 0, overdue: 0, break: 0, trial: trialList.length, archive: archiveList.length };
    mainList.forEach((s) => { const k = payStatus(s); c[k] = (c[k] || 0) + 1; });
    c.outstanding = c.pending + c.overdue;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainList, trialList, archiveList, pay.accounts, newMode]);
  const rows =
    filter === 'all' ? mainList :
    filter === 'trial' ? trialList :
    filter === 'archive' ? archiveList :
    filter === 'break' ? mainList.filter(isBreakS) :
    filter === 'outstanding' ? mainList.filter((s) => ['pending', 'overdue'].includes(payStatus(s))) :
    mainList.filter((s) => payStatus(s) === filter);

  // Split the current rows into one section per group (sorted by name),
  // each carrying that group's assigned teacher(s), with any student
  // whose group no longer exists collected in a trailing "Unassigned"
  // section instead of silently dropped.
  const groupedRows = useMemo(() => {
    const byGroup = new Map();
    for (const s of rows) {
      const key = groups.some((g) => g.id === s.groupId) ? s.groupId : '__unassigned';
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key).push(s);
    }
    const sections = groups
      .filter((g) => byGroup.has(g.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((g) => ({ id: g.id, name: g.name, level: g.level, teacherNames: g.teacherNames || [], rows: byGroup.get(g.id) }));
    if (byGroup.has('__unassigned')) {
      sections.push({ id: '__unassigned', name: st.unassigned, level: '', teacherNames: null, rows: byGroup.get('__unassigned') });
    }
    return sections;
  }, [rows, groups, st.unassigned]);

  function startCreate() {
    setEditingId(null);
    setForm({ ...emptyForm, groupId: groups[0]?.id || '' });
    setFormError('');
    setShowForm(true);
  }
  function startEdit(s) {
    setEditingId(s.id);
    const start = { ...emptyForm, ...s, amountDue: String(s.amountDue ?? ''), discount: String(s.discount || '') };
    origForm.current = start;
    setForm(start);
    setFormError('');
    setShowForm(true);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const body = { ...form, amountDue: Number(form.amountDue) || 0, discount: Number(form.discount) || 0 };
      // Only what was changed is sent: a payment recorded while this window was open (new date, new status) must not be overwritten.
      const changed = Object.fromEntries(Object.entries(body).filter(([k, v]) => String(v ?? '') !== String(k === 'amountDue' || k === 'discount' ? Number(origForm.current?.[k]) || 0 : origForm.current?.[k] ?? '')));
      if (changed.dueDate !== undefined) changed.dueDateEdited = true; // typed on purpose: the server keeps it
      if (editingId) await api(`/students/${editingId}`, { method: 'PATCH', body: changed });
      else await api('/students', { method: 'POST', body });
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : st.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(s) {
    if (!confirm(st.confirmRemove(s.name))) return;
    try {
      await api(`/students/${s.id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  function onCall(s) {
    if (!s.parentPhone) return;
    startCall(s.parentPhone, s.name);
  }

  async function onMessage(s) {
    if (messagingId) return;
    setMessagingId(s.id);
    try {
      const { id } = await api(`/students/${s.id}/conversation`, { method: 'POST' });
      openConversation?.(id);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : st.errorGeneric);
    } finally {
      setMessagingId(null);
    }
  }

  async function onRestore(s) {
    if (!confirm(ar.confirmRestore(s.name))) return;
    try { await api(`/students/${s.id}/restore`, { method: 'POST' }); await refresh(); await pay.refresh(); }
    catch (err) { alert(err instanceof ApiError ? err.message : ar.errorGeneric); }
  }

  const [admissionBusyId, setAdmissionBusyId] = useState(null);
  async function onAdmit(s) {
    setAdmissionBusyId(s.id);
    try {
      await api(`/students/${s.id}/admit`, { method: 'POST' });
      await refresh();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : st.errorGeneric);
    } finally {
      setAdmissionBusyId(null);
    }
  }
  async function onReject(s) {
    if (!confirm(st.confirmReject(s.name))) return;
    setAdmissionBusyId(s.id);
    try {
      await api(`/students/${s.id}/reject`, { method: 'POST' });
      await refresh();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : st.errorGeneric);
      setAdmissionBusyId(null);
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
        {canPay && pay.settings && (
          <div className="filters" style={{ marginBottom: 0, alignItems: 'center' }} title={pp.mode.help}>
            <span className="section__note">{pp.mode.label}:</span>
            {['legacy', 'new'].map((m) => (
              <button key={m} className="filter" data-testid={`mode-${m}`} data-active={pay.settings.mode === m} onClick={() => switchMode(m)}>{pp.mode[m]}</button>
            ))}
          </div>
        )}
        {canExport && (
          <button className="btn btn--ghost btn--sm" onClick={onExport} disabled={exporting}>
            <IconSheet /> {exporting ? t('common.exporting') : t('common.exportXlsx')}
          </button>
        )}
        <button className="btn btn--primary btn--sm" onClick={startCreate} disabled={groups.length === 0}>
          <IconPlus /> {st.addStudent}
        </button>
      </div>

      {showForm && (
        <Modal title={editingId ? form.name : st.addStudent} onClose={() => setShowForm(false)}>
          {editingId && (
            <div className="sc-backlink"><button type="button" className="sc-link" data-testid="open-card-from-edit" onClick={() => { const id = editingId; setShowForm(false); setCardId(id); }}>← {tr.studentCard.backToCard}</button></div>
          )}
          {editingId && canPay && newMode && (() => {
            const es = students.find((x) => x.id === editingId);
            const acc = es && es.status !== 'archived' ? account(es) : null;
            if (!acc) return null;
            const none = acc.status === 'undetermined' || acc.status === 'break';
            const tone = { overdue: 'bad', pending: 'warn', advance: 'accent', paid: 'good', undetermined: 'neutral' };
            const amount = none ? '—' : acc.status === 'advance' ? `+${fmtMoney(acc.advance, acc.currency)}` : acc.status === 'overdue' ? `−${fmtMoney(acc.owed, acc.currency)}` : fmtMoney(acc.owed, acc.currency);
            return (
              <div className="edit-pay" data-testid="edit-pay">
                <div className="edit-pay__info">
                  <small>{pp.cols.debt}</small>
                  <b data-testid="edit-pay-amount">{amount}</b>
                  <Tag scheme={acc.status === 'break' ? 'neutral' : tone[acc.status]} dot>{acc.status === 'break' ? sy.tag : pp.status[acc.status]}</Tag>
                  {es.dueDate && <small>{pp.cols.deadline}: {es.dueDate}</small>}
                </div>
                <button type="button" className="btn btn--primary btn--sm" data-testid="edit-open-cash" onClick={() => setPayForId(editingId)}>{pp.openCash}</button>
              </div>
            );
          })()}
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{fl.fullName}</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
            <label className="field">
              <span>{fl.group}</span>
              <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} required>
                <option value="" disabled>{fl.selectGroup}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name} — {g.level}</option>)}
              </select>
            </label>
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{sy.field}</span>
              <select data-testid="study-status" value={form.studyStatus === 'break' ? 'break' : 'learning'} onChange={(e) => setForm({ ...form, studyStatus: e.target.value, breakSince: e.target.value === 'break' ? (form.breakSince || thisDate()) : '' })}>
                <option value="learning">{sy.learning}</option>
                <option value="break">{sy.break}</option>
              </select>
              <span className="section__note">{sy.hint}</span>
            </label>
            {form.studyStatus === 'break' && (
              <div style={{ gridColumn: 'span 2' }}>
                <DatePicker testId="break-date" label={sy.appliedOn} value={form.breakSince || ''} max={thisDate()} onChange={(d) => setForm((f) => ({ ...f, breakSince: d || thisDate() }))} />
              </div>
            )}
            {!newMode && (
              <>
                <label className="field">
                  <span>{fl.paymentStatus}</span>
                  <select value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })}>
                    <option value="paid">{st.statusPaid}</option>
                    <option value="pending">{st.statusPending}</option>
                    <option value="overdue">{st.statusOverdue}</option>
                  </select>
                </label>
                <label className="field">
                  <span>{fl.amountDue}</span>
                  <input type="number" min="0" value={form.amountDue} onChange={(e) => setForm({ ...form, amountDue: e.target.value })} />
                </label>
              </>
            )}
            <label className="field">
              <span>{fl.discount}</span>
              <input type="number" min="0" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} placeholder={fl.discountPlaceholder} />
            </label>
            <label className="field">
              <span>{fl.currency}</span>
              <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="field">
              <span>{fl.dueDate}</span>
              <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </label>
            <label className="field">
              <span>{fl.receiptUrl}</span>
              <input value={form.receiptUrl} onChange={(e) => setForm({ ...form, receiptUrl: e.target.value })} placeholder={fl.receiptUrlPlaceholder} />
            </label>
            <label className="field">
              <span>{fl.guardianPhone}</span>
              <input value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />
            </label>
            <label className="field">
              <span>{fl.lastContact}</span>
              <input value={form.lastContact} onChange={(e) => setForm({ ...form, lastContact: e.target.value })} placeholder={fl.lastContactPlaceholder} />
            </label>
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{ar.typeField}</span>
              <select value={form.isTrial ? 'trial' : 'main'} onChange={(e) => setForm({ ...form, isTrial: e.target.value === 'trial' })}>
                <option value="main">{ar.typeMain}</option>
                <option value="trial">{ar.typeTrial}</option>
              </select>
              <span className="section__note">{ar.trialHint}</span>
            </label>
          </div>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {busy ? t('common.saving') : editingId ? t('common.saveChanges') : st.addStudent}
            </button>
          </div>
        </form>
        </Modal>
      )}

      {cardId && (
        <StudentCardModal
          studentId={cardId}
          onClose={() => setCardId(null)}
          onEdit={() => { const s = students.find((x) => x.id === cardId); setCardId(null); if (s) startEdit(s); }}
        />
      )}
      {loginPanelId && students.find((s) => s.id === loginPanelId) && (
        <StudentLoginPanel
          student={students.find((s) => s.id === loginPanelId)}
          lg={st.login}
          onClose={() => setLoginPanelId(null)}
          onRefresh={refresh}
        />
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      {loading ? (
        <div className="table-wrap" style={{ padding: 16, color: 'var(--muted)' }}>{st.loading}</div>
      ) : rows.length === 0 ? (
        <div className="table-wrap" style={{ padding: 16, color: 'var(--muted)' }}>{filter === 'all' ? st.noStudents : filter === 'archive' ? ar.noArchive : filter === 'trial' ? ar.noTrial : st.noMatches}</div>
      ) : (
        groupedRows.map((section) => (
          <div className="group-section" key={section.id}>
            <div className="group-section__head">
              <div className="group-section__title">
                {section.name}
                {section.level && <Tag scheme="accent">{section.level}</Tag>}
              </div>
              {newMode && section.id !== '__unassigned' && (() => {
                const cal = pay.calendars[section.id];
                const g = groups.find((x) => x.id === section.id);
                const names = cal ? weekdayLabels(cal.days, lang) : [];
                return (
                  <button className="btn btn--ghost btn--sm" data-testid="open-calendar" title={pp.calendar.open} onClick={() => g && setCalGroup(g)} style={{ marginLeft: 'auto' }}>
                    {monthName(pay.month || thisMonth(), lang)}{names.length ? ` ${names.join('/')}` : ''} <IconCalendar />
                  </button>
                );
              })()}
              {section.teacherNames !== null && (
                <span className="group-section__teacher" style={newMode ? { marginLeft: 0 } : undefined}>
                  {section.teacherNames.length ? section.teacherNames.join(', ') : gr.noTeachers}
                </span>
              )}
            </div>
            <div className="group-section__body">
              <table className="table-cards">
                <thead>
                  <tr>
                    {filter === 'archive' ? (
                      <><th>{st.colStudent}</th><th>{ar.reason}</th><th>{ar.date}</th><th>{st.colTelegram}</th><th></th></>
                    ) : newMode ? (
                      <><th>{st.colStudent}</th><th>{pp.cols.payment}</th><th>{pp.cols.debt}</th><th>{pp.cols.deadline}</th><th>{st.colTelegram}</th><th></th></>
                    ) : (
                      <><th>{st.colStudent}</th><th>{st.colPayment}</th><th>{st.colAmountDue}</th><th>{st.colDueDate}</th><th>{st.colTelegram}</th><th></th></>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((s) => {
                    const [scheme, label] = statusTag[s.paymentStatus] || statusTag.pending;
                    const acc = account(s);
                    const tone = { overdue: 'bad', pending: 'warn', advance: 'accent', paid: 'good', undetermined: 'neutral' };
                    return (
                      <tr key={s.id} data-row-id={s.id} className={highlightId === s.id ? 'search-highlight' : undefined} style={s.status === 'archived' ? { opacity: 0.8 } : undefined}>
                        <td className="cell--full">
                          <div className="who">
                            <Avatar tint={tintFor(s.id)} initials={initialsFor(s.name)} />
                            <div className="who__name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <button type="button" className="linklike who__open" data-testid="open-student-card" title={tr.studentCard.open} onClick={() => setCardId(s.id)} style={{ font: 'inherit', fontWeight: 'inherit', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit', textAlign: 'left' }}>{s.name}</button>
                              {s.trialCredit?.amount > 0 && s.status !== 'archived' && <Tag scheme="good">{ch.creditTag(fmtMoney(s.trialCredit.amount, s.trialCredit.currency))}</Tag>}
                              {isBreakS(s) && s.status !== 'archived' && <span title={s.breakSince ? sy.since(s.breakSince) : undefined}><Tag scheme="neutral">{sy.tag}{s.breakSince ? ` · ${s.breakSince.slice(5)}` : ''}</Tag></span>}
                              {s.admissionStatus === 'pending' && <Tag scheme="warn">{st.pendingAdmission}</Tag>}
                              {s.isTrial && s.status !== 'archived' && filter !== 'trial' && <Tag scheme="accent">{ar.trialTag}</Tag>}
                            </div>
                          </div>
                        </td>
                        {filter === 'archive' ? (
                          <>
                            <td data-label={ar.reason}>{ar.reasons[s.archiveReason] || s.archiveReason || '—'}{s.archiveNote && <div className="section__note">{s.archiveNote}</div>}</td>
                            <td className="date" data-label={ar.date}>{s.archivedAt || '—'}{s.archivedByName && <div className="section__note">{s.archivedByName}</div>}</td>
                          </>
                        ) : acc ? (
                          <>
                            <td className="amt" data-testid="tuition" data-label={pp.cols.payment}>
                              {Boolean(acc.discount) && <div className="section__note" style={{ color: 'var(--good)' }}>↘ {fmtMoney(acc.discount, acc.currency)}</div>}
                              {acc.tuition !== undefined ? fmtMoney(acc.tuition, acc.currency) : '—'}
                            </td>
                            <td className="amt" data-testid="debt-cell" data-label={pp.cols.debt}>
                              {acc.status === 'undetermined' || acc.status === 'break' ? (
                                <div>—</div>
                              ) : (
                                <button
                                  type="button"
                                  className="linklike"
                                  data-testid="amount-button"
                                  title={acc.previousDebt > 0 ? pp.breakdown(fmtMoney(acc.previousDebt, acc.currency), fmtMoney(acc.currentRemaining, acc.currency)) : pp.openCash}
                                  onClick={() => setPayForId(s.id)}
                                  style={{ color: acc.status === 'overdue' ? 'var(--bad)' : acc.status === 'advance' ? 'var(--accent)' : undefined, font: 'inherit', fontWeight: 700, background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
                                >
                                  {acc.status === 'advance' ? `+${fmtMoney(acc.advance, acc.currency)}` : acc.status === 'overdue' ? `−${fmtMoney(acc.owed, acc.currency)}` : fmtMoney(acc.owed, acc.currency)}
                                </button>
                              )}
                              <div className="row-actions" style={{ alignItems: 'center', marginTop: 4 }}>
                                <span title={acc.status === 'undetermined' ? pp.reasons[acc.reason] : undefined}>
                                  <Tag scheme={acc.status === 'break' ? 'neutral' : tone[acc.status]} dot>{acc.status === 'break' ? sy.tag : pp.status[acc.status]}</Tag>
                                </span>
                                {acc.lastReceiptUrl && (
                                  <a className="iconbtn" title={st.viewReceipt} href={acc.lastReceiptUrl} target="_blank" rel="noreferrer"><IconLink /></a>
                                )}
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td data-label={st.colPayment}>
                              <div className="row-actions" style={{ alignItems: 'center' }}>
                                <Tag scheme={isBreakS(s) ? 'neutral' : scheme} dot>{isBreakS(s) ? sy.tag : label}</Tag>
                                {s.receiptUrl && (
                                  <a className="iconbtn" title={st.viewReceipt} href={s.receiptUrl} target="_blank" rel="noreferrer">
                                    <IconLink />
                                  </a>
                                )}
                              </div>
                            </td>
                            <td className="amt" data-label={st.colAmountDue}>
                              {s.amountDue && !isBreakS(s) ? `${s.amountDue.toLocaleString()} ${s.currency || 'UZS'}` : '—'}
                              {Boolean(s.discount) && !isBreakS(s) && (
                                <div className="section__note">-{s.discount.toLocaleString()} {s.currency || 'UZS'}</div>
                              )}
                            </td>
                          </>
                        )}
                        {filter !== 'archive' && <td className="date" data-label={newMode ? pp.cols.deadline : st.colDueDate}>{s.dueDate}</td>}
                        <td className="mono" data-label={st.colTelegram}>{s.telegramHandle || '—'}</td>
                        <td className="cell--full">
                          <div className="row-actions">
                            {canAdmit && s.admissionStatus === 'pending' && (
                              <>
                                <button
                                  className="iconbtn"
                                  title={st.admit}
                                  disabled={admissionBusyId === s.id}
                                  onClick={() => onAdmit(s)}
                                  style={{ color: 'var(--good)' }}
                                >
                                  <IconCheckCircle />
                                </button>
                                <button
                                  className="iconbtn"
                                  title={st.reject}
                                  disabled={admissionBusyId === s.id}
                                  onClick={() => onReject(s)}
                                  style={{ color: 'var(--bad)' }}
                                >
                                  <IconX />
                                </button>
                              </>
                            )}
                            {canPay && s.isTrial && s.status !== 'archived' && (
                              <button type="button" className="btn btn--sm btn--primary" data-testid="continue-btn" onClick={() => setContinueFor(s)}>{ch.button} →</button>
                            )}
                            {canMessage && (
                              <button className="iconbtn" title={st.message} disabled={messagingId === s.id} onClick={() => onMessage(s)}>
                                <IconMessage />
                              </button>
                            )}
                            <button className="iconbtn" title={s.parentPhone ? st.call : st.callNoPhone} disabled={!s.parentPhone} onClick={() => onCall(s)}>
                              <IconPhone />
                            </button>
                            <button className="iconbtn" title={st.login.openPanel} onClick={() => setLoginPanelId(s.id)}><IconSend /></button>
                            {s.status === 'archived'
                              ? <button className="btn btn--ghost btn--sm" onClick={() => onRestore(s)}>{ar.restore}</button>
                              : <button className="iconbtn" title={ar.archive} onClick={() => setArchiveFor(s)}><IconArchive /></button>}
                            <button className="iconbtn" title={t('common.edit')} onClick={() => startEdit(s)}><IconEdit /></button>
                            <button className="iconbtn" title={t('common.remove')} onClick={() => onDelete(s)}><IconTrash /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
      {continueFor && <ContinueModal student={continueFor} onClose={() => setContinueFor(null)} onDone={async () => { await refresh(); await pay.refresh(); }} />}
      {archiveFor && <ArchiveModal student={archiveFor} onClose={() => setArchiveFor(null)} onDone={async () => { await refresh(); await pay.refresh(); }} />}
      {payForId && students.find((x) => x.id === payForId) && (
        <CashModal
          student={students.find((x) => x.id === payForId)}
          account={pay.accounts[payForId]}
          settings={pay.settings}
          onClose={() => setPayForId(null)}
          onSaved={async () => { await pay.refresh(); await refresh(); }}
        />
      )}
      {calGroup && <CalendarModal group={calGroup} month={pay.month || thisMonth()} canEdit={canPay} onClose={() => setCalGroup(null)} onSaved={pay.refresh} />}
    </div>
  );
}
