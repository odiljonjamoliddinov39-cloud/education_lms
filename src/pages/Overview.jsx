import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveRefresh } from '../lib/dataSync.js';
import { useApiList } from '../hooks/useApiList.js';
import { usePaymentInfo } from '../hooks/usePayments.js';
import { useAuth } from '../auth/AuthContext.jsx';
import ScheduleBoard from '../components/ScheduleBoard.jsx';
import { computeProgress } from '../lib/progress.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { api, ApiError } from '../api.js';
import { canAccess } from '../roles.js';
import { IconUsers, IconWallet, IconAlertTriangle, IconGrid, IconCheckCircle, IconGlobe, IconBook, IconCalendar, IconX, IconLink } from '../components/icons.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import OverviewDashboard from '../components/overview/OverviewDashboard.jsx';

const DAY_CODES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// A student's dueDate is when their *next* payment is owed — once staff
// rolls it forward into next month, that's the signal they're set up to
// continue past this cycle. There's no separate "renewed" flag or payment
// history to compare against, so this reads directly off the one date
// field that already exists, rather than introducing new tracking.
function nextMonthKey() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function sessionDays(s) {
  return Array.isArray(s.days) ? s.days : s.day ? [s.day] : [];
}

// Counts accounts whose role is literally named "Teacher" — not every
// account with lessons permission (that would include admins). Requires
// the 'groups' permission like the /api/teachers picker it sits next to;
// fetched the same way as the online stats: skipped silently rather than
// showing a 403 on the dashboard.
function useTeacherCount(enabled) {
  const [count, setCount] = useState(null);
  const load = useCallback(() => {
    if (!enabled) return;
    api('/teachers/count').then(({ count }) => setCount(count)).catch(() => {});
  }, [enabled]);

  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);

  return count;
}

export default function Overview({ openStudentsFilter, onNavigate }) {
  const { role } = useAuth();
  const canSeeBilling = Boolean(role?.permissions?.students);
  const canSeeTeachers = Boolean(role?.permissions?.groups);
  const canAdmit = Boolean(role?.permissions?.admissions);
  // Admin and manager get the full timetable board; everyone else keeps the
  // plain weekly list of their own groups.
  const canSchedule = Boolean(role?.permissions?.schedule);
  // A teacher (only their own groups, with the lessons section) gets the board in its teacher form.
  const showBoard = canSchedule || Boolean(role && !role.unscoped && role.permissions?.lessons);
  const canManageGroups = Boolean(role?.permissions?.groups);
  const canSeeGroupsPage = canAccess(role, 'groups');
  const canSeeTeamPage = canAccess(role, 'team');
  const canSeeHomeworkPage = canAccess(role, 'homework');
  const { t, tr } = useLanguage();
  const ov = tr.overview;
  const renewalCardRef = useRef(null);
  const { items: allStudents, loading: loadingStudents, refresh: refreshStudents } = useApiList('/students');
  // Probniy (testing) students are counted on their own: they never feed the
  // main student totals or sums, and get their own tiles and payment lines.
  // Students on a break carry no debt, so they are left out of every figure here.
  // When the new payment view is on, each student's money comes from the worked-out
  // account (what they really owe) instead of the old hand-typed fields.
  const pay = usePaymentInfo(canSeeBilling);
  const newPayMode = canSeeBilling && pay.settings?.mode === 'new';
  const billed = useMemo(() => allStudents
    .filter((s) => s.studyStatus !== 'break')
    .map((s) => {
      const a = newPayMode ? pay.accounts[s.id] : null;
      if (!a) return s;
      const status = a.status === 'overdue' ? 'overdue' : a.status === 'paid' || a.status === 'advance' ? 'paid' : 'pending';
      const amountDue = a.status === 'overdue' || a.status === 'pending' ? a.owed : status === 'paid' ? a.tuition || 0 : 0;
      return { ...s, paymentStatus: status, amountDue, currency: a.currency || s.currency };
    }), [allStudents, newPayMode, pay.accounts]);
  const students = useMemo(() => billed.filter((s) => !s.isTrial), [billed]);
  const probniy = useMemo(() => billed.filter((s) => s.isTrial), [billed]);
  const { items: groups, loading: loadingGroups, refresh: refreshGroups } = useApiList('/groups');
  const { items: homework, loading: loadingHomework } = useApiList('/homework');
  const loading = loadingStudents || loadingGroups || loadingHomework;
  const totalTeacherCount = useTeacherCount(canSeeTeachers);

  // Online and offline students/groups now live in the same collections —
  // Group.mode is the only thing distinguishing them, so every split below
  // reads straight off that instead of a separate system's own numbers.
  const groupModeById = useMemo(() => new Map(groups.map((g) => [g.id, g.mode])), [groups]);
  const isOnlineStudent = (s) => groupModeById.get(s.groupId) === 'online';
  const onlineGroupsArr = useMemo(() => groups.filter((g) => g.mode === 'online'), [groups]);
  const offlineGroupsArr = useMemo(() => groups.filter((g) => g.mode !== 'online'), [groups]);
  // A teacher is "online" or "offline" by which groups they're assigned
  // to teach — the same account could in principle teach both, so these
  // are two independent counts, not a split of one total.
  const onlineTeacherIdCount = useMemo(() => new Set(onlineGroupsArr.flatMap((g) => g.teacherIds || [])).size, [onlineGroupsArr]);
  const offlineTeacherIdCount = useMemo(() => new Set(offlineGroupsArr.flatMap((g) => g.teacherIds || [])).size, [offlineGroupsArr]);

  const stats = useMemo(() => {
    const paid = students.filter((s) => s.paymentStatus === 'paid');
    const paidSum = paid.reduce((sum, s) => sum + (s.amountDue || 0), 0);
    const overdue = students.filter((s) => s.paymentStatus === 'overdue');
    const outstanding = students
      .filter((s) => s.paymentStatus !== 'paid')
      .reduce((sum, s) => sum + (s.amountDue || 0), 0);
    const overdueSum = overdue.reduce((sum, s) => sum + (s.amountDue || 0), 0);

    let doneTotal = 0, rosterTotal = 0;
    for (const hw of homework) {
      const p = computeProgress(hw, allStudents);
      doneTotal += p.done;
      rosterTotal += p.total;
    }
    const homeworkPct = rosterTotal ? Math.round((doneTotal / rosterTotal) * 100) : 0;

    return { totalStudents: students.length, paidCount: paid.length, paidSum, outstanding, overdueCount: overdue.length, overdueSum, homeworkPct };
  }, [students, allStudents, homework]);

  // Same figures as the main ones, for probniy students only.
  const probniyStats = useMemo(() => {
    const paid = probniy.filter((s) => s.paymentStatus === 'paid');
    const overdue = probniy.filter((s) => s.paymentStatus === 'overdue');
    const sum = (list) => list.reduce((total, s) => total + (s.amountDue || 0), 0);
    return {
      count: probniy.length,
      groupCount: new Set(probniy.map((s) => s.groupId)).size,
      paidCount: paid.length,
      paidSum: sum(paid),
      outstanding: sum(probniy.filter((s) => s.paymentStatus !== 'paid')),
      overdueCount: overdue.length,
    };
  }, [probniy]);

  // Which students are already renewed into next month's cycle, and which
  // still need it — computed fresh each render so "next month" is always
  // relative to today, not stale from when the page first loaded.
  const renewal = useMemo(() => {
    if (!canSeeBilling) return null;
    const targetKey = nextMonthKey();
    const renewed = [];
    const needsRenewal = [];
    for (const s of students) {
      if (ISO_DATE.test(s.dueDate) && s.dueDate.slice(0, 7) === targetKey) renewed.push(s);
      else needsRenewal.push(s);
    }
    return { renewedCount: renewed.length, needsRenewal };
  }, [students, canSeeBilling]);

  // Every group's sessions, bucketed by weekday, so the dashboard can show
  // a full week instead of just Monday. The online program has no
  // schedule/session data in its API, so this is offline-only.
  const sessionsByDay = useMemo(() => {
    const byDay = Object.fromEntries(DAY_CODES.map((d) => [d, []]));
    for (const g of groups) {
      for (const s of g.sessions || []) {
        for (const day of sessionDays(s)) {
          if (byDay[day]) byDay[day].push({ ...s, group: g });
        }
      }
    }
    for (const day of DAY_CODES) byDay[day].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    return byDay;
  }, [groups]);

  // Payment fields are stripped from /students for roles without the
  // students permission, so this list (and the billing stat tiles/
  // payments overview below) would be misleading rather than merely
  // empty — skip them.
  const recentActivity = useMemo(
    () => (canSeeBilling ? students.filter((s) => s.paymentStatus !== 'pending').slice(0, 5) : []),
    [students, canSeeBilling]
  );
  function byCurrency(list) {
    const map = {};
    for (const s of list) {
      const cur = s.currency || 'UZS';
      if (!map[cur]) map[cur] = { paid: 0, unpaid: 0 };
      if (s.paymentStatus === 'paid') map[cur].paid += s.amountDue || 0;
      else map[cur].unpaid += s.amountDue || 0;
    }
    return map;
  }
  const offlineByCurrency = useMemo(
    () => (canSeeBilling ? byCurrency(students.filter((s) => !isOnlineStudent(s))) : {}),
    [students, canSeeBilling, groupModeById]
  );
  const onlineByCurrency = useMemo(
    () => (canSeeBilling ? byCurrency(students.filter((s) => isOnlineStudent(s))) : {}),
    [students, canSeeBilling, groupModeById]
  );
  const probniyByCurrency = useMemo(
    () => (canSeeBilling ? byCurrency(probniy) : {}),
    [probniy, canSeeBilling]
  );
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';

  // Students who self-registered through the Telegram bot with no
  // matching staff-entered record — not yet let into the actual Telegram
  // group (server/telegram/accessControl.js declines their join request,
  // and online groups never issued them an invite link) until admitted
  // here or on the Students page.
  const pendingAdmissions = useMemo(
    () => (canAdmit ? students.filter((s) => s.admissionStatus === 'pending') : []),
    [students, canAdmit]
  );
  const [admissionBusyId, setAdmissionBusyId] = useState(null);
  async function onAdmit(s) {
    setAdmissionBusyId(s.id);
    try {
      await api(`/students/${s.id}/admit`, { method: 'POST' });
      await refreshStudents();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : ov.admissionErrorGeneric);
    } finally {
      setAdmissionBusyId(null);
    }
  }
  async function onReject(s) {
    if (!confirm(ov.confirmRejectAdmission(s.name))) return;
    setAdmissionBusyId(s.id);
    try {
      await api(`/students/${s.id}/reject`, { method: 'POST' });
      await refreshStudents();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : ov.admissionErrorGeneric);
      setAdmissionBusyId(null);
    }
  }

  // Manual fallback for a Telegram group the automatic my_chat_member
  // listener missed (most commonly: the bot was added to it before this
  // install had that listener at all — there's no Bot API call that
  // lists every chat a bot is in, so staff supplying the chat id
  // directly is the only way to recover one of those).
  const [showLinkGroup, setShowLinkGroup] = useState(false);
  const [linkChatId, setLinkChatId] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');
  async function onLinkTelegramGroup(e) {
    e.preventDefault();
    setLinkError('');
    setLinkBusy(true);
    try {
      await api('/groups/link-telegram', { method: 'POST', body: { tgChatId: linkChatId.trim() } });
      setShowLinkGroup(false);
      setLinkChatId('');
      await refreshGroups();
      onNavigate?.('groups');
    } catch (err) {
      setLinkError(err instanceof ApiError ? err.message : ov.linkGroupErrorGeneric);
    } finally {
      setLinkBusy(false);
    }
  }

  if (loading) {
    return <div className="content"><p className="section__note">{ov.loading}</p></div>;
  }

  const offlineStudentsCount = students.filter((s) => !isOnlineStudent(s)).length;
  const onlineStudentsCount = students.filter((s) => isOnlineStudent(s)).length;
  const offlineGroupsCount = offlineGroupsArr.length;
  const onlineGroupsCount = onlineGroupsArr.length;
  const hasOnlineProgram = onlineGroupsCount > 0;

  // Every tile that can go somewhere does — but only to a page this role
  // can actually see. Several tiles (Total Students, Total Groups, Total
  // Teachers, Homework Completion) render for roles that lack the
  // permission their destination page needs, so each onClick is guarded
  // by canAccess rather than assuming "the tile is visible" means "the
  // page is reachable".
  const goStudents = canSeeBilling ? (filter) => openStudentsFilter?.(filter) : undefined;
  const goGroups = canSeeGroupsPage ? () => onNavigate?.('groups') : undefined;
  const goTeam = canSeeTeamPage ? () => onNavigate?.('team') : undefined;
  const goHomework = canSeeHomeworkPage ? () => onNavigate?.('homework') : undefined;
  const goRenewal = canSeeBilling ? () => renewalCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : undefined;

  const STATS = [
    { Icon: IconUsers, tone: 'accent', value: String(stats.totalStudents), label: ov.totalStudents, meta: ov.totalStudentsMeta(offlineStudentsCount, onlineStudentsCount), onClick: goStudents && (() => goStudents('all')) },
    { Icon: IconUsers, tone: 'accent', value: String(offlineStudentsCount), label: ov.offlineStudents, meta: ov.offlineStudentsMeta(offlineGroupsCount), onClick: goStudents && (() => goStudents('all')) },
    ...(hasOnlineProgram ? [
      { Icon: IconGlobe, tone: 'accent', value: String(onlineStudentsCount), label: ov.onlineStudentsLabel, meta: ov.onlineStudentsMeta(onlineGroupsCount), onClick: goStudents && (() => goStudents('all')) },
    ] : []),
    ...(canSeeBilling ? [
      { Icon: IconWallet, tone: 'good', value: stats.paidSum.toLocaleString(), label: ov.paidLabel(stats.paidCount), meta: ov.paidMeta, onClick: () => goStudents('paid') },
      { Icon: IconWallet, tone: 'accent', value: stats.outstanding.toLocaleString(), label: ov.outstandingBalance, meta: ov.outstandingMeta, onClick: () => goStudents('outstanding') },
      { Icon: IconAlertTriangle, tone: 'bad', value: stats.overdueSum.toLocaleString(), label: ov.overdueLabel(stats.overdueCount), meta: stats.overdueCount ? ov.overdueNeedsFollowup : ov.overdueAllClear, onClick: () => goStudents('overdue') },
      { Icon: IconCalendar, tone: renewal.needsRenewal.length ? 'accent' : 'good', value: String(renewal.renewedCount), label: ov.renewedLabel, meta: ov.renewedMeta(stats.totalStudents), onClick: goRenewal },
    ] : []),
    { Icon: IconUsers, tone: 'accent', value: String(probniyStats.count), label: ov.probniyStudents, meta: ov.probniyMeta(probniyStats.groupCount), onClick: goStudents && (() => goStudents('trial')) },
    ...(canSeeBilling ? [
      { Icon: IconWallet, tone: 'good', value: probniyStats.paidSum.toLocaleString(), label: ov.probniyPaidLabel(probniyStats.paidCount), meta: ov.probniyPaidMeta, onClick: () => goStudents('trial') },
      { Icon: IconWallet, tone: probniyStats.overdueCount ? 'bad' : 'accent', value: probniyStats.outstanding.toLocaleString(), label: ov.probniyOutstanding, meta: probniyStats.overdueCount ? ov.probniyOverdueMeta(probniyStats.overdueCount) : ov.probniyOutstandingMeta, onClick: () => goStudents('trial') },
    ] : []),
    { Icon: IconGrid, tone: 'accent', value: String(offlineGroupsCount + onlineGroupsCount), label: ov.totalGroups, meta: ov.totalGroupsMeta(offlineGroupsCount, onlineGroupsCount), onClick: goGroups },
    { Icon: IconGrid, tone: 'accent', value: String(offlineGroupsCount), label: ov.activeGroups, meta: ov.activeGroupsMeta(offlineStudentsCount), onClick: goGroups },
    ...(hasOnlineProgram ? [
      { Icon: IconGlobe, tone: 'accent', value: String(onlineGroupsCount), label: ov.onlineGroups, meta: ov.onlineGroupsMeta(onlineStudentsCount), onClick: goGroups },
    ] : []),
    ...(totalTeacherCount !== null ? [
      { Icon: IconBook, tone: 'accent', value: String(totalTeacherCount), label: ov.totalTeachers, meta: ov.totalTeachersMeta(offlineTeacherIdCount, onlineTeacherIdCount), onClick: goTeam },
      { Icon: IconBook, tone: 'accent', value: String(offlineTeacherIdCount), label: ov.teacherCount, meta: ov.teacherCountMeta, onClick: goTeam },
      ...(hasOnlineProgram ? [
        { Icon: IconGlobe, tone: 'accent', value: String(onlineTeacherIdCount), label: ov.onlineTeachersLabel, meta: ov.onlineTeachersMeta, onClick: goTeam },
      ] : []),
    ] : []),
    { Icon: IconCheckCircle, tone: 'good', value: `${stats.homeworkPct}%`, label: ov.homeworkCompletion, meta: ov.homeworkMeta(homework.length), onClick: goHomework },
  ];

  const showPaymentsOverview = canSeeBilling;

  return (
    <div className="content">
      {canManageGroups && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowLinkGroup(true)}>
            <IconLink /> {ov.linkTelegramGroup}
          </button>
        </div>
      )}

      {showLinkGroup && (
        <Modal title={ov.linkTelegramGroupTitle} onClose={() => setShowLinkGroup(false)}>
          <form className="panel-form" onSubmit={onLinkTelegramGroup}>
            <div className="section__note">{ov.linkTelegramGroupHint}</div>
            <label className="field">
              <span>{tr.groups.tgChatId}</span>
              <input value={linkChatId} onChange={(e) => setLinkChatId(e.target.value)} placeholder="-100…" required />
              <span className="section__note">{tr.groups.tgChatIdHint}</span>
            </label>
            {linkError && <div className="login__error">{linkError}</div>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowLinkGroup(false)}>{t('common.cancel')}</button>
              <button type="submit" className="btn btn--primary btn--sm" disabled={linkBusy}>
                {linkBusy ? ov.linkingGroup : ov.linkTelegramGroup}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {pendingAdmissions.length > 0 && (
        <div className="card" style={{ marginBottom: 20, borderColor: 'var(--warn)' }}>
          <div className="card__head">
            <span className="card__title">
              <IconAlertTriangle style={{ color: 'var(--warn)', marginInlineEnd: 6, verticalAlign: 'middle' }} />
              {ov.pendingAdmissionsTitle}
            </span>
            <span className="section__note mono">{ov.pendingAdmissionsMeta(pendingAdmissions.length)}</span>
          </div>
          <ul className="list">
            {pendingAdmissions.map((s) => (
              <li key={s.id}>
                <div className="list__main">
                  <div className="list__title">{s.name}</div>
                  <div className="list__sub">{groupName(s.groupId)}</div>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn--sm"
                    style={{ background: 'var(--good)', color: '#fff', borderColor: 'var(--good)' }}
                    disabled={admissionBusyId === s.id}
                    onClick={() => onAdmit(s)}
                  >
                    {ov.admit}
                  </button>
                  <button
                    type="button"
                    className="iconbtn"
                    title={ov.reject}
                    disabled={admissionBusyId === s.id}
                    onClick={() => onReject(s)}
                  >
                    <IconX />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="stat-grid">
        {STATS.map((s, i) => {
          const Tile = s.onClick ? 'button' : 'div';
          return (
            <Tile
              className="stat-card"
              data-clickable={Boolean(s.onClick)}
              type={s.onClick ? 'button' : undefined}
              onClick={s.onClick}
              key={i}
            >
              <div className="stat-card__top">
                <span className="stat-card__label">{s.label}</span>
                <div className="stat-card__icon" data-tone={s.tone}><s.Icon /></div>
              </div>
              <div className="stat-card__value" data-long={String(s.value).length > 7}>{s.value}</div>
              <div className="stat-card__meta">{s.meta}</div>
            </Tile>
          );
        })}
      </div>

      <OverviewDashboard students={students} allStudents={allStudents} groups={groups} homework={homework} canSeeBilling={canSeeBilling} canSeeSchedule={canSeeGroupsPage} onNavigate={onNavigate} openStudentsFilter={goStudents} />

      {showBoard ? (
        <ScheduleBoard canEdit={canSchedule} canSetup={Boolean(role?.unscoped) && canSchedule} />
      ) : (
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card__head">
          <span className="card__title">{ov.weeklyTimetable}</span>
          <span className="section__note mono">{ov.acrossAllGroups}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          {DAY_CODES.map((day) => (
            <div key={day} style={{ borderInlineStart: '1px solid var(--line)' }}>
              <div className="section__note" style={{ padding: '10px 18px 0', fontWeight: 700 }}>{tr.groups.days[day]}</div>
              <ul className="list">
                {sessionsByDay[day].length === 0 ? (
                  <li className="section__note" style={{ padding: '10px 18px' }}>{ov.noSessionsThisDay}</li>
                ) : (
                  sessionsByDay[day].map((s, i) => (
                    <li key={i}>
                      <span className="list__time mono">{s.time}</span>
                      <div className="list__main">
                        <div className="list__title">{s.group.name} — {s.group.level}</div>
                        <div className="list__sub">{s.room}</div>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </div>
          ))}
        </div>
      </div>
      )}

      <section className={canSeeBilling || showPaymentsOverview ? 'split' : undefined}>
        {showPaymentsOverview && (
          <div className="card">
            <div className="card__head">
              <span className="card__title">{ov.paymentsOverview}</span>
            </div>
            <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {canSeeBilling && (
                <div>
                  <div className="section__note" style={{ marginBottom: 6, fontWeight: 700 }}>{ov.offlinePayments}</div>
                  {Object.keys(offlineByCurrency).length === 0 ? (
                    <div className="section__note">{ov.noPaidOverdue}</div>
                  ) : (
                    Object.entries(offlineByCurrency).map(([currency, sums]) => (
                      <div key={currency} className="list__sub" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <span>{currency}</span>
                        <span className="mono">{ov.paidUnpaid(sums.paid.toLocaleString(), sums.unpaid.toLocaleString())}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
              {canSeeBilling && (
                <div data-testid="probniy-payments">
                  <div className="section__note" style={{ marginBottom: 6, fontWeight: 700 }}>{ov.probniyPayments}</div>
                  {Object.keys(probniyByCurrency).length === 0 ? (
                    <div className="section__note">{ov.noPaidOverdue}</div>
                  ) : (
                    Object.entries(probniyByCurrency).map(([currency, sums]) => (
                      <div key={currency} className="list__sub" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <span>{currency}</span>
                        <span className="mono">{ov.paidUnpaid(sums.paid.toLocaleString(), sums.unpaid.toLocaleString())}</span>
                      </div>
                    ))
                  )}
                  {['kept', 'credited'].map((k) => {
                    const sums = pay.trial?.[k] || {};
                    const n = pay.trial?.[`${k}Count`] || 0;
                    return Object.entries(sums).map(([currency, amount]) => (
                      <div key={`${k}-${currency}`} className="list__sub" data-testid={`probniy-${k}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <span>{tr.trialChain[k]} · {tr.trialChain.count(n)}</span>
                        <span className="mono">{Math.round(amount).toLocaleString()} {currency}</span>
                      </div>
                    ));
                  })}
                </div>
              )}
              {canSeeBilling && hasOnlineProgram && (
                <div>
                  <div className="section__note" style={{ marginBottom: 6, fontWeight: 700 }}>{ov.onlinePayments}</div>
                  {Object.keys(onlineByCurrency).length === 0 ? (
                    <div className="section__note">{ov.noPaidOverdue}</div>
                  ) : (
                    Object.entries(onlineByCurrency).map(([currency, sums]) => (
                      <div key={currency} className="list__sub" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <span>{currency}</span>
                        <span className="mono">{ov.paidUnpaid(sums.paid.toLocaleString(), sums.unpaid.toLocaleString())}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {canSeeBilling && (
          <div className="card">
            <div className="card__head">
              <span className="card__title">{ov.recentPaymentActivity}</span>
            </div>
            <ul className="list">
              {recentActivity.length === 0 && <li className="section__note" style={{ padding: '12px 18px' }}>{ov.noPaidOverdue}</li>}
              {recentActivity.map((s) => (
                <li
                  key={s.id}
                  data-clickable={Boolean(openStudentsFilter)}
                  onClick={() => openStudentsFilter?.(s.paymentStatus)}
                >
                  <div className="list__main">
                    <div className="list__title">{s.name}</div>
                    <div className="list__sub">{groupName(s.groupId)} · {s.dueDate}</div>
                  </div>
                  <Tag scheme={s.paymentStatus === 'paid' ? 'good' : 'bad'}>{s.paymentStatus === 'paid' ? ov.paid : ov.overdue}</Tag>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {canSeeBilling && (
        <div className="card" style={{ marginTop: 20 }} ref={renewalCardRef}>
          <div className="card__head">
            <span className="card__title">{ov.renewalCardTitle}</span>
            <span className="section__note mono">{ov.renewalCardMeta(renewal.needsRenewal.length)}</span>
          </div>
          <ul className="list">
            {renewal.needsRenewal.length === 0 ? (
              <li className="section__note" style={{ padding: '12px 18px' }}>{ov.allRenewed}</li>
            ) : (
              renewal.needsRenewal.slice(0, 8).map((s) => (
                <li
                  key={s.id}
                  data-clickable={Boolean(openStudentsFilter)}
                  onClick={() => openStudentsFilter?.(s.paymentStatus)}
                >
                  <div className="list__main">
                    <div className="list__title">{s.name}</div>
                    <div className="list__sub">{groupName(s.groupId)} · {s.dueDate || ov.noDueDate}</div>
                  </div>
                  <Tag scheme="warn">{ov.needsRenewal}</Tag>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
