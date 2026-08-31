import { IconUsers, IconWallet, IconAlertTriangle, IconGrid, IconCheckCircle } from '../components/icons.jsx';
import Tag from '../components/Tag.jsx';

const STATS = [
  { Icon: IconUsers, tone: 'accent', value: '128', label: 'Total Students', meta: '+6 enrolled this month' },
  { Icon: IconWallet, tone: 'good', value: '$18,420', label: 'Payments Collected', meta: 'of $22,900 billed · MTD' },
  { Icon: IconAlertTriangle, tone: 'bad', value: '$2,150', label: 'Overdue · 7 students', meta: 'oldest: 20 days' },
  { Icon: IconGrid, tone: 'accent', value: '9', label: 'Active Groups', meta: 'across 3 levels' },
  { Icon: IconCheckCircle, tone: 'good', value: '82%', label: 'Homework Completion', meta: 'last 7 days' },
];

const SESSIONS = [
  { time: '14:00', title: 'Satellite Comms — Level 1', sub: 'Room C3 · Elena Vostrikova · 18 students' },
  { time: '15:00', title: 'Astrodynamics — Level 2', sub: 'Room B1 · Dr. Aris Thorne · 12 students' },
  { time: '16:00', title: 'Orbital Mechanics — Level 2', sub: 'Room B2 · Dr. Aris Thorne · 14 students' },
];

const ACTIVITY = [
  { name: 'Lucas Ferreira', sub: 'Satellite Comms · Nov 1', scheme: 'good', label: 'Paid' },
  { name: 'Ethan Brooks', sub: 'Mission Design · Oct 30', scheme: 'good', label: 'Paid' },
  { name: 'Sofia Marín', sub: 'Mission Design · Oct 28', scheme: 'good', label: 'Paid' },
  { name: 'Yuki Tanaka', sub: 'Propulsion Systems · was due Oct 20', scheme: 'bad', label: 'Overdue' },
  { name: 'Priya Nair', sub: 'Orbital Mechanics · was due Oct 15', scheme: 'bad', label: 'Overdue' },
];

export default function Overview() {
  return (
    <div className="content">
      <div className="stat-grid">
        {STATS.map((s) => (
          <div className="stat-card" key={s.label}>
            <div className="stat-card__icon" data-tone={s.tone}>
              <s.Icon />
            </div>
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
            <span className="card__title">Today&rsquo;s Sessions</span>
            <span className="section__note mono">Mon, Nov 4</span>
          </div>
          <ul className="list">
            {SESSIONS.map((s) => (
              <li key={s.title}>
                <span className="list__time mono">{s.time}</span>
                <div className="list__main">
                  <div className="list__title">{s.title}</div>
                  <div className="list__sub">{s.sub}</div>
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
            {ACTIVITY.map((a) => (
              <li key={a.name}>
                <div className="list__main">
                  <div className="list__title">{a.name}</div>
                  <div className="list__sub">{a.sub}</div>
                </div>
                <Tag scheme={a.scheme}>{a.label}</Tag>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
