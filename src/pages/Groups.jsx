import { groups } from '../data.js';
import Avatar from '../components/Avatar.jsx';
import Tag from '../components/Tag.jsx';

export default function Groups() {
  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">Active Groups</span>
        <span className="section__note">{groups.length} groups · 3 levels</span>
      </div>
      <div className="card-grid">
        {groups.map((g) => (
          <div className="group-card" key={g.name}>
            <div className="group-card__head">
              <div>
                <div className="group-card__name">{g.name}</div>
                <div className="group-card__meta" style={{ marginTop: 4 }}>
                  {g.instructor}
                </div>
              </div>
              <Tag scheme="accent">{g.level}</Tag>
            </div>
            <div className="group-card__meta">
              <div className="group-card__stack">
                {g.tints.map((t, i) => (
                  <Avatar key={i} tint={t} initials="" />
                ))}
              </div>
              {g.count} students
            </div>
            <ul className="timetable">
              {g.sessions.map(([day, time, room]) => (
                <li key={day + time}>
                  <span className="day">{day}</span>
                  <span className="time">{time}</span>
                  <span className="room">{room}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
