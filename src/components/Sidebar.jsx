import { IconOrbit, IconGrid, IconUsers, IconCalendar, IconChat, IconBook, IconClipboard, IconShield, IconLogout } from './icons.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { ROLE_LABELS } from '../roles.js';

const ALL_NAV_ITEMS = [
  { key: 'overview', label: 'Overview', Icon: IconGrid },
  { key: 'students', label: 'Students & Payments', Icon: IconUsers },
  { key: 'groups', label: 'Groups & Timetables', Icon: IconCalendar },
  { key: 'parents', label: 'Parents', Icon: IconChat },
  { key: 'lessons', label: 'Lessons & Materials', Icon: IconBook },
  { key: 'homework', label: 'Homework', Icon: IconClipboard },
  { key: 'team', label: 'Team & Roles', Icon: IconShield },
];

function initialsFor(name) {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export default function Sidebar({ active, onNavigate, allowedPages }) {
  const { user, logout } = useAuth();
  const items = ALL_NAV_ITEMS.filter((item) => allowedPages.includes(item.key));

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
        {items.map(({ key, label, Icon }) => (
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
        <div className="rail__avatar">{initialsFor(user.name)}</div>
        <div className="rail__who">
          <div className="rail__name">{user.name}</div>
          <div className="rail__role">{ROLE_LABELS[user.role]}</div>
        </div>
        <button className="rail__logout" aria-label="Log out" title="Log out" onClick={logout}>
          <IconLogout />
        </button>
      </div>
    </nav>
  );
}
