import { useMemo } from 'react';
import { useApiList } from '../hooks/useApiList.js';
import { computeProgress } from '../lib/progress.js';
import { IconUsers, IconWallet, IconAlertTriangle, IconGrid, IconCheckCircle } from '../components/icons.jsx';
import Tag from '../components/Tag.jsx';

export default function Overview() {
  const { items: students, loading: loadingStudents } = useApiList('/students');
  const { items: groups, loading: loadingGroups } = useApiList('/groups');
  const { items: homework, loading: loadingHomework } = useApiList('/homework');
  const loading = loadingStudents || loadingGroups || loadingHomework;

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
    () => groups.flatMap((g) => (g.sessions || []).filter((s) => s.day === 'Mon').map((s) => ({ ...s, group: g }))),
    [groups]
  );

  const recentActivity = useMemo(
    () => students.filter((s) => s.paymentStatus !== 'pending').slice(0, 5),
    [students]
  );
  const groupName = (id) => groups.find((g) => g.id === id)?.name || 'Unassigned';

  if (loading) {
    return <div className="content"><p className="section__note">Loading dashboard…</p></div>;
  }

  const STATS = [
    { Icon: IconUsers, tone: 'accent', value: String(stats.totalStudents), label: 'Total Students', meta: `across ${stats.activeGroups} groups` },
    { Icon: IconWallet, tone: 'accent', value: `$${stats.outstanding.toLocaleString()}`, label: 'Outstanding Balance', meta: 'pending + overdue' },
    { Icon: IconAlertTriangle, tone: 'bad', value: `$${stats.overdueSum.toLocaleString()}`, label: `Overdue · ${stats.overdueCount} student${stats.overdueCount === 1 ? '' : 's'}`, meta: stats.overdueCount ? 'needs follow-up' : 'all clear' },
    { Icon: IconGrid, tone: 'accent', value: String(stats.activeGroups), label: 'Active Groups', meta: `${students.length} students total` },
    { Icon: IconCheckCircle, tone: 'good', value: `${stats.homeworkPct}%`, label: 'Homework Completion', meta: `${homework.length} assignment${homework.length === 1 ? '' : 's'}` },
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

      <section className="split">
        <div className="card">
          <div className="card__head">
            <span className="card__title">Monday Sessions</span>
            <span className="section__note mono">across all groups</span>
          </div>
          <ul className="list">
            {todaysSessions.length === 0 && <li className="section__note" style={{ padding: '12px 18px' }}>No Monday sessions scheduled.</li>}
            {todaysSessions.map((s, i) => (
              <li key={i}>
                <span className="list__time mono">{s.time}</span>
                <div className="list__main">
                  <div className="list__title">{s.group.name} — {s.group.level}</div>
                  <div className="list__sub">{s.room} · {s.group.instructor} · {s.group.studentCount} students</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <div className="card__head">
            <span className="card__title">Recent Payment Activity</span>
          </div>
          <ul className="list">
            {recentActivity.length === 0 && <li className="section__note" style={{ padding: '12px 18px' }}>No paid or overdue students yet.</li>}
            {recentActivity.map((s) => (
              <li key={s.id}>
                <div className="list__main">
                  <div className="list__title">{s.name}</div>
                  <div className="list__sub">{groupName(s.groupId)} · {s.dueDate}</div>
                </div>
                <Tag scheme={s.paymentStatus === 'paid' ? 'good' : 'bad'}>{s.paymentStatus === 'paid' ? 'Paid' : 'Overdue'}</Tag>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
