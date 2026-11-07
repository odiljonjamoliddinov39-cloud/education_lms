import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useWebphone } from '../telephony/WebphoneContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import CashModal from '../components/CashModal.jsx';
import ArchiveModal from '../components/ArchiveModal.jsx';
import { usePaymentInfo } from '../hooks/usePayments.js';
import { fmtMoney, STATUS_SCHEME } from '../lib/money.js';
import { IconArchive, IconWallet, IconPlus, IconEdit, IconTrash, IconLink, IconSheet, IconPhone, IconMessage, IconSend, IconCheckCircle, IconX } from '../components/icons.jsx';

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
  parentPhone: '', lastContact: '', isTrial: false,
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

export default function Students({ initialFilter, onConsumeInitialFilter, initialHighlightId, onConsumeInitialHighlight, openConversation }) {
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
  const ar = tr.archive;
  const pp = tr.payments;
  const statusTag = { paid: ['good', st.statusPaid], pending: ['warn', st.statusPending], overdue: ['bad', st.statusOverdue] };
  const FILTERS = [
    { key: 'all', label: st.filterAll },
    { key: 'paid', label: st.filterPaid },
    { key: 'pending', label: st.filterPending },
    { key: 'overdue', label: st.filterOverdue },
    { key: 'outstanding', label: st.filterOutstanding },
  ];

  const { items: students, loading, error, refresh } = useApiList('/students');
  const { items: groups } = useApiList('/groups');
  const [filter, setFilter] = useState('all');

  // Arriving from an Overview stat tile (e.g. "Overdue") pre-selects that
  // filter instead of landing on the unfiltered list.
  useEffect(() => {
    if (!initialFilter) return;
    setFilter(initialFilter);
    onConsumeInitialFilter?.();
  }, [initialFilter, onConsumeInitialFilter]);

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
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loginPanelId, setLoginPanelId] = useState(null);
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

  const counts = useMemo(() => {
    const c = { all: students.length, paid: 0, pending: 0, overdue: 0 };
    students.forEach((s) => { c[s.paymentStatus] = (c[s.paymentStatus] || 0) + 1; });
    c.outstanding = c.pending + c.overdue;
    return c;
  }, [students]);
  const rows =
    filter === 'all' ? students :
    filter === 'outstanding' ? students.filter((s) => s.paymentStatus !== 'paid') :
    students.filter((s) => s.paymentStatus === filter);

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
    setForm({ ...emptyForm, ...s, amountDue: String(s.amountDue ?? ''), discount: String(s.discount || '') });
    setFormError('');
    setShowForm(true);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const body = { ...form, amountDue: Number(form.amountDue) || 0, discount: Number(form.discount) || 0 };
      if (editingId) await api(`/students/${editingId}`, { method: 'PATCH', body });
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
            <label className="checkbox-chip" style={{ justifyContent: 'flex-start', gridColumn: 'span 2' }}>
              <input type="checkbox" checked={Boolean(form.isTrial)} onChange={(e) => setForm({ ...form, isTrial: e.target.checked })} />
              <span>{ar.trialField}</span>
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
        <div className="table-wrap" style={{ padding: 16, color: 'var(--muted)' }}>{filter === 'all' ? st.noStudents : st.noMatches}</div>
      ) : (
        groupedRows.map((section) => (
          <div className="group-section" key={section.id}>
            <div className="group-section__head">
              <div className="group-section__title">
                {section.name}
                {section.level && <Tag scheme="accent">{section.level}</Tag>}
              </div>
              {section.teacherNames !== null && (
                <span className="group-section__teacher">
                  {section.teacherNames.length ? section.teacherNames.join(', ') : gr.noTeachers}
                </span>
              )}
            </div>
            <div className="group-section__body">
              <table>
                <thead>
                  <tr>
                    <th>{st.colStudent}</th><th>{st.colPayment}</th><th>{st.colAmountDue}</th><th>{st.colDueDate}</th><th>{st.colTelegram}</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((s) => {
                    const [scheme, label] = statusTag[s.paymentStatus] || statusTag.pending;
                    return (
                      <tr key={s.id} data-row-id={s.id} className={highlightId === s.id ? 'search-highlight' : undefined}>
                        <td>
                          <div className="who">
                            <Avatar tint={tintFor(s.id)} initials={initialsFor(s.name)} />
                            <div className="who__name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {s.name}
                              {s.admissionStatus === 'pending' && <Tag scheme="warn">{st.pendingAdmission}</Tag>}
                              {s.isTrial && <Tag scheme="accent">{ar.trialTag}</Tag>}
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="row-actions" style={{ alignItems: 'center' }}>
                            {newMode && pay.balances[s.id]
                              ? <Tag scheme={STATUS_SCHEME[pay.balances[s.id].status]} dot>{pp.status[pay.balances[s.id].status]}</Tag>
                              : <Tag scheme={scheme} dot>{label}</Tag>}
                            {s.receiptUrl && (
                              <a className="iconbtn" title={st.viewReceipt} href={s.receiptUrl} target="_blank" rel="noreferrer">
                                <IconLink />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="amt">
                          {newMode && pay.balances[s.id] ? (() => {
                            const b = pay.balances[s.id];
                            if (b.status === 'undetermined') return <span className="section__note">{pp.reasons[b.reason]}</span>;
                            return (
                              <span title={pp.breakdown(fmtMoney(b.previousDebt, b.currency), fmtMoney(b.currentDue, b.currency))}>
                                {b.owed > 0 ? fmtMoney(b.owed, b.currency) : b.advance > 0 ? `+${fmtMoney(b.advance, b.currency)}` : '0'}
                              </span>
                            );
                          })() : s.amountDue ? `${s.amountDue.toLocaleString()} ${s.currency || 'UZS'}` : '—'}
                          {Boolean(s.discount) && (
                            <div className="section__note">-{s.discount.toLocaleString()} {s.currency || 'UZS'}</div>
                          )}
                        </td>
                        <td className="date">{s.dueDate}</td>
                        <td className="mono">{s.telegramHandle || '—'}</td>
                        <td>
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
                            {canPay && (
                              <button className="iconbtn" title={pp.record} onClick={() => setPayForId(s.id)}><IconWallet /></button>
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
                            <button className="iconbtn" title={ar.archive} onClick={() => setArchiveFor(s)}><IconArchive /></button>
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
      {archiveFor && <ArchiveModal student={archiveFor} onClose={() => setArchiveFor(null)} onDone={async () => { await refresh(); await pay.refresh(); }} />}
      {payForId && students.find((x) => x.id === payForId) && (
        <CashModal
          student={students.find((x) => x.id === payForId)}
          balance={pay.balances[payForId]}
          settings={pay.settings}
          onClose={() => setPayForId(null)}
          onSaved={pay.refresh}
        />
      )}
    </div>
  );
}
