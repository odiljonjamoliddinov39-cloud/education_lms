import { useEffect, useMemo, useState } from 'react';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { computeProgress } from '../lib/progress.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { api } from '../api.js';
import { IconUsers, IconWallet, IconAlertTriangle, IconGrid, IconCheckCircle, IconGlobe, IconBook } from '../components/icons.jsx';
import Tag from '../components/Tag.jsx';

// Separate from the students/groups/homework loading gate below: the
// online-groups integration lives on another server and may not be
// connected at all, so this fetches independently and just omits its
// stat card rather than blocking (or erroring out) the whole dashboard.
function useOnlineGroupsStat(enabled) {
  const [stat, setStat] = useState(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    api('/online/groups')
      .then(({ items }) => {
        if (cancelled) return;
        const totalActive = items.reduce((sum, g) => sum + (g.activeMemberCount || 0), 0);
        setStat({ groupCount: items.length, activeMemberCount: totalActive });
      })
      .catch(() => {
        // Not connected, no permission, or the remote API is unreachable
        // right now — any of those just means "don't show the card".
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return stat;
}

// Counts accounts whose role is literally named "Teacher" — not every
// account with lessons permission (that would include admins). Requires
// the 'groups' permission like the /api/teachers picker it sits next to;
// fetched the same way as the online stat: skipped silently rather than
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

export default function Overview() {
  const { role } = useAuth();
  const canSeeBilling = Boolean(role?.permissions?.students);
  const canSeeOnline = Boolean(role?.permissions?.online);
  const canSeeTeachers = Boolean(role?.permissions?.groups);
  const { t, tr } = useLanguage();
  const ov = tr.overview;
  const { items: students, loading: loadingStudents } = useApiList('/students');
  const { items: groups, loading: loadingGroups } = useApiList('/groups');
  const { items: homework, loading: loadingHomework } = useApiList('/homework');
  const loading = loadingStudents || loadingGroups || loadingHomework;
  const onlineStat = useOnlineGroupsStat(canSeeOnline);
  const teacherCount = useTeacherCount(canSeeTeachers);

  const stats = useMemo(() => {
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

    return { totalStudents: students.length, outstanding, overdueCount: overdue.length, overdueSum, activeGroups: groups.length, homeworkPct };
  }, [students, groups, homework]);

  const todaysSessions = useMemo(
    () =>
      groups.flatMap((g) =>
        (g.sessions || [])
          .filter((s) => (Array.isArray(s.days) ? s.days : s.day ? [s.day] : []).includes('Mon'))
          .map((s) => ({ ...s, group: g }))
      ),
    [groups]
  );

  // Payment fields are stripped from /students for roles without the
  // students permission, so this list (and the two billing stat tiles
  // below) would be misleading rather than merely empty — skip them.
  const recentActivity = useMemo(
    () => (canSeeBilling ? students.filter((s) => s.paymentStatus !== 'pending').slice(0, 5) : []),
    [students, canSeeBilling]
  );
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';

  if (loading) {
    return <div className="content"><p className="section__note">{ov.loading}</p></div>;
  }

  const offlineCount = stats.totalStudents;
  const onlineCount = onlineStat?.activeMemberCount ?? 0;
  const combinedTotal = offlineCount + onlineCount;

  const STATS = [
    { Icon: IconUsers, tone: 'accent', value: String(combinedTotal), label: ov.totalStudents, meta: ov.totalStudentsMeta(offlineCount, onlineCount) },
    { Icon: IconUsers, tone: 'accent', value: String(offlineCount), label: ov.offlineStudents, meta: ov.offlineStudentsMeta(stats.activeGroups) },
    ...(canSeeBilling ? [
      { Icon: IconWallet, tone: 'accent', value: stats.outstanding.toLocaleString(), label: ov.outstandingBalance, meta: ov.outstandingMeta },
      { Icon: IconAlertTriangle, tone: 'bad', value: stats.overdueSum.toLocaleString(), label: ov.overdueLabel(stats.overdueCount), meta: stats.overdueCount ? ov.overdueNeedsFollowup : ov.overdueAllClear },
    ] : []),
    { Icon: IconGrid, tone: 'accent', value: String(stats.activeGroups), label: ov.activeGroups, meta: ov.activeGroupsMeta(students.length) },
    { Icon: IconCheckCircle, tone: 'good', value: `${stats.homeworkPct}%`, label: ov.homeworkCompletion, meta: ov.homeworkMeta(homework.length) },
    ...(teacherCount !== null ? [
      { Icon: IconBook, tone: 'accent', value: String(teacherCount), label: ov.teacherCount, meta: ov.teacherCountMeta },
    ] : []),
    ...(onlineStat ? [
      { Icon: IconGlobe, tone: 'accent', value: String(onlineStat.groupCount), label: ov.onlineGroups, meta: ov.onlineGroupsMeta(onlineStat.activeMemberCount) },
    ] : []),
  ];

  return (
    <div className="content">
      <div className="stat-grid">
        {STATS.map((s) => (
          <div className="stat-card" key={s.label}>
            <div className="stat-card__icon" data-tone={s.tone}><s.Icon /></div>
            <div>
              <div className="stat-card__value mono">{s.value}</div>
              <div className="stat-card__label">{s.label}</div>
              <div className="stat-card__meta">{s.meta}</div>
            </div>
          </div>
        ))}
      </div>

      <section className={canSeeBilling ? 'split' : undefined}>
        <div className="card">
          <div className="card__head">
            <span className="card__title">{ov.mondaySessions}</span>
            <span className="section__note mono">{ov.acrossAllGroups}</span>
          </div>
          <ul className="list">
            {todaysSessions.length === 0 && <li className="section__note" style={{ padding: '12px 18px' }}>{ov.noMondaySessions}</li>}
            {todaysSessions.map((s, i) => (
              <li key={i}>
                <span className="list__time mono">{s.time}</span>
                <div className="list__main">
                  <div className="list__title">{s.group.name} — {s.group.level}</div>
                  <div className="list__sub">
                    {s.room} · {s.group.teacherNames?.length ? s.group.teacherNames.join(', ') : tr.groups.noTeachers} · {s.group.studentCount} {ov.studentsSuffix}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {canSeeBilling && (
          <div className="card">
            <div className="card__head">
              <span className="card__title">{ov.recentPaymentActivity}</span>
            </div>
            <ul className="list">
              {recentActivity.length === 0 && <li className="section__note" style={{ padding: '12px 18px' }}>{ov.noPaidOverdue}</li>}
              {recentActivity.map((s) => (
                <li key={s.id}>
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
    </div>
  );
}
