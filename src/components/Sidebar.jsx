import { IconOrbit, IconGrid, IconUsers, IconCalendar, IconChat, IconBook, IconClipboard, IconShield, IconLogout } from './icons.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';

const ALL_NAV_ITEMS = [
  { key: 'overview', navKey: 'overview', Icon: IconGrid },
  { key: 'students', navKey: 'students', Icon: IconUsers },
  { key: 'groups', navKey: 'groups', Icon: IconCalendar },
  { key: 'parents', navKey: 'parents', Icon: IconChat },
  { key: 'lessons', navKey: 'lessons', Icon: IconBook },
  { key: 'homework', navKey: 'homework', Icon: IconClipboard },
  { key: 'team', navKey: 'team', Icon: IconShield },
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
  const { t } = useLanguage();
  const items = ALL_NAV_ITEMS.filter((item) => allowedPages.includes(item.key));

  return (
    <nav className="rail" aria-label="Primary">
      <div className="rail__brand">
        <IconOrbit className="rail__mark" />
        <div>
          <div className="rail__word">LAUNCH DECK</div>
          <div className="rail__sub">{t('brand.sub')}</div>
        </div>
      </div>

      <ul className="rail__nav">
        {items.map(({ key, navKey, Icon }) => (
          <li key={key}>
            <button
              className="rail__item"
              data-current={active === key}
              onClick={() => onNavigate(key)}
            >
              <Icon />
              {t(`nav.${navKey}`)}
            </button>
          </li>
        ))}
      </ul>

      <div className="rail__spacer" />

      <div className="rail__footer">
        <div className="rail__avatar">{initialsFor(user.name)}</div>
        <div className="rail__who">
          <div className="rail__name">{user.name}</div>
          <div className="rail__role">{t(`roles.${user.role}`)}</div>
        </div>
        <button className="rail__logout" aria-label={t('common.logOut')} title={t('common.logOut')} onClick={logout}>
          <IconLogout />
        </button>
      </div>
    </nav>
  );
}
