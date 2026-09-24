import { useEffect, useMemo, useRef, useState } from 'react';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { computeProgress } from '../lib/progress.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { api } from '../api.js';
import { canAccess } from '../roles.js';
import { IconUsers, IconWallet, IconAlertTriangle, IconGrid, IconCheckCircle, IconGlobe, IconBook, IconCalendar } from '../components/icons.jsx';
import Tag from '../components/Tag.jsx';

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

// One combined call for the whole online-program picture (group/student/
// teacher headcounts + payment totals) — separate from the students/
// groups/homework loading gate below, since the online integration lives
// on another server and may not be connected at all. Fetches
// independently and just omits its stat cards rather than blocking (or
// erroring out) the whole dashboard.
function useOnlineDashboardStats(enabled) {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    api('/online/dashboard-stats')
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {
        // Not connected, no permission, or the remote API is unreachable
        // right now — any of those just means "don't show the cards".
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return stats;
}

// Counts accounts whose role is literally named "Teacher" — not every
// account with lessons permission (that would include admins). Requires
// the 'groups' permission like the /api/teachers picker it sits next to;
// fetched the same way as the online stats: skipped silently rather than
// showing a 403 on the dashboard.
function useTeacherCount(enabled) {
  const [count, setCount] = useState(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    api('/teachers/count')
      .then(({ count }) => {
        if (!cancelled) setCount(count);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return count;
}

export default function Overview({ openStudentsFilter, onNavigate }) {
  const { role } = useAuth();
  const canSeeBilling = Boolean(role?.permissions?.students);
  const canSeeOnline = Boolean(role?.permissions?.online);
  const canSeeTeachers = Boolean(role?.permissions?.groups);
  const canSeeGroupsPage = canAccess(role, 'groups');
  const canSeeTeamPage = canAccess(role, 'team');
  const canSeeHomeworkPage = canAccess(role, 'homework');
  const canSeeOnlinePage = canAccess(role, 'online');
  const { tr } = useLanguage();
  const ov = tr.overview;
  const renewalCardRef = useRef(null);
  const { items: students, loading: loadingStudents } = useApiList('/students');
  const { items: groups, loading: loadingGroups } = useApiList('/groups');
  const { items: homework, loading: loadingHomework } = useApiList('/homework');
  const loading = loadingStudents || loadingGroups || loadingHomework;
  const onlineStats = useOnlineDashboardStats(canSeeOnline);
  const offlineTeacherCount = useTeacherCount(canSeeTeachers);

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
      const p = computeProgress(hw, students);
      doneTotal += p.done;
      rosterTotal += p.total;
    }
    const homeworkPct = rosterTotal ? Math.round((doneTotal / rosterTotal) * 100) : 0;

    return { totalStudents: students.length, paidCount: paid.length, paidSum, outstanding, overdueCount: overdue.length, overdueSum, activeGroups: groups.length, homeworkPct };
  }, [students, groups, homework]);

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
  const offlineByCurrency = useMemo(() => {
    if (!canSeeBilling) return {};
    const map = {};
    for (const s of students) {
      const cur = s.currency || 'UZS';
      if (!map[cur]) map[cur] = { paid: 0, unpaid: 0 };
      if (s.paymentStatus === 'paid') map[cur].paid += s.amountDue || 0;
      else map[cur].unpaid += s.amountDue || 0;
    }
    return map;
  }, [students, canSeeBilling]);
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';

  if (loading) {
    return <div className="content"><p className="section__note">{ov.loading}</p></div>;
  }

  const offlineStudents = stats.totalStudents;
  const onlineStudents = onlineStats?.studentCount ?? 0;
  const offlineGroups = stats.activeGroups;
  const onlineGroups = onlineStats?.groupCount ?? 0;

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
  const goOnline = canSeeOnlinePage ? () => onNavigate?.('online') : undefined;
  const goRenewal = canSeeBilling ? () => renewalCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : undefined;

  const STATS = [
    { Icon: IconUsers, tone: 'accent', value: String(offlineStudents + onlineStudents), label: ov.totalStudents, meta: ov.totalStudentsMeta(offlineStudents, onlineStudents), onClick: goStudents && (() => goStudents('all')) },
    { Icon: IconUsers, tone: 'accent', value: String(offlineStudents), label: ov.offlineStudents, meta: ov.offlineStudentsMeta(offlineGroups), onClick: goStudents && (() => goStudents('all')) },
    ...(onlineStats ? [
      { Icon: IconGlobe, tone: 'accent', value: String(onlineStudents), label: ov.onlineStudentsLabel, meta: ov.onlineStudentsMeta(onlineGroups), onClick: goOnline },
    ] : []),
    ...(canSeeBilling ? [
      { Icon: IconWallet, tone: 'good', value: stats.paidSum.toLocaleString(), label: ov.paidLabel(stats.paidCount), meta: ov.paidMeta, onClick: () => goStudents('paid') },
      { Icon: IconWallet, tone: 'accent', value: stats.outstanding.toLocaleString(), label: ov.outstandingBalance, meta: ov.outstandingMeta, onClick: () => goStudents('outstanding') },
      { Icon: IconAlertTriangle, tone: 'bad', value: stats.overdueSum.toLocaleString(), label: ov.overdueLabel(stats.overdueCount), meta: stats.overdueCount ? ov.overdueNeedsFollowup : ov.overdueAllClear, onClick: () => goStudents('overdue') },
      { Icon: IconCalendar, tone: renewal.needsRenewal.length ? 'accent' : 'good', value: String(renewal.renewedCount), label: ov.renewedLabel, meta: ov.renewedMeta(stats.totalStudents), onClick: goRenewal },
    ] : []),
    { Icon: IconGrid, tone: 'accent', value: String(offlineGroups + onlineGroups), label: ov.totalGroups, meta: ov.totalGroupsMeta(offlineGroups, onlineGroups), onClick: goGroups },
    { Icon: IconGrid, tone: 'accent', value: String(offlineGroups), label: ov.activeGroups, meta: ov.activeGroupsMeta(students.length), onClick: goGroups },
    ...(onlineStats ? [
      { Icon: IconGlobe, tone: 'accent', value: String(onlineGroups), label: ov.onlineGroups, meta: ov.onlineGroupsMeta(onlineStudents), onClick: goOnline },
    ] : []),
    ...(offlineTeacherCount !== null ? [
      { Icon: IconBook, tone: 'accent', value: String(offlineTeacherCount + (onlineStats?.teacherCount ?? 0)), label: ov.totalTeachers, meta: ov.totalTeachersMeta(offlineTeacherCount, onlineStats?.teacherCount ?? 0), onClick: goTeam },
      { Icon: IconBook, tone: 'accent', value: String(offlineTeacherCount), label: ov.teacherCount, meta: ov.teacherCountMeta, onClick: goTeam },
      ...(onlineStats ? [
        { Icon: IconGlobe, tone: 'accent', value: String(onlineStats.teacherCount), label: ov.onlineTeachersLabel, meta: ov.onlineTeachersMeta, onClick: goOnline },
      ] : []),
    ] : []),
    { Icon: IconCheckCircle, tone: 'good', value: `${stats.homeworkPct}%`, label: ov.homeworkCompletion, meta: ov.homeworkMeta(homework.length), onClick: goHomework },
  ];

  const showPaymentsOverview = canSeeBilling || (canSeeOnline && onlineStats);

  return (
    <div className="content">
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
              <div className="stat-card__icon" data-tone={s.tone}><s.Icon /></div>
              <div>
                <div className="stat-card__value mono">{s.value}</div>
                <div className="stat-card__label">{s.label}</div>
                <div className="stat-card__meta">{s.meta}</div>
              </div>
            </Tile>
          );
        })}
      </div>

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
              {canSeeOnline && onlineStats && (
                <div>
                  <div className="section__note" style={{ marginBottom: 6, fontWeight: 700 }}>{ov.onlinePayments}</div>
                  <div className="list__sub" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <span>{ov.paidUnpaidCount(onlineStats.fullyPaidCount, onlineStats.count)}</span>
                    <span className="mono">{ov.paidUnpaid(onlineStats.totalPaid.toLocaleString(), onlineStats.totalDebt.toLocaleString())}</span>
                  </div>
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
