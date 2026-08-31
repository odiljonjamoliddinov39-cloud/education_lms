import { IconOrbit, IconGrid, IconUsers, IconCalendar, IconChat, IconBook, IconClipboard, IconLogout } from './icons.jsx';

const NAV_ITEMS = [
  { key: 'overview', label: 'Overview', Icon: IconGrid },
  { key: 'students', label: 'Students & Payments', Icon: IconUsers },
  { key: 'groups', label: 'Groups & Timetables', Icon: IconCalendar },
  { key: 'parents', label: 'Parents', Icon: IconChat },
  { key: 'lessons', label: 'Lessons & Materials', Icon: IconBook },
  { key: 'homework', label: 'Homework', Icon: IconClipboard },
];

export default function Sidebar({ active, onNavigate }) {
  return (
    <nav className="rail" aria-label="Primary">
      <div className="rail__brand">
        <IconOrbit className="rail__mark" />
        <div>
          <div className="rail__word">LAUNCH DECK</div>
          <div className="rail__sub">Space Eng. Academy</div>
        </div>
      </div>

      <ul className="rail__nav">
        {NAV_ITEMS.map(({ key, label, Icon }) => (
          <li key={key}>
            <button
              className="rail__item"
              data-current={active === key}
              onClick={() => onNavigate(key)}
            >
              <Icon />
              {label}
            </button>
          </li>
        ))}
      </ul>

      <div className="rail__spacer" />

      <div className="rail__footer">
        <div className="rail__avatar">AT</div>
        <div className="rail__who">
          <div className="rail__name">Dr. Aris Thorne</div>
          <div className="rail__role">Lead Instructor</div>
        </div>
        <button className="rail__logout" aria-label="Log out" title="Log out">
          <IconLogout />
        </button>
      </div>
    </nav>
  );
}

export { NAV_ITEMS };
