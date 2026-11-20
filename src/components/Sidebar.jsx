import { IconGrid, IconUsers, IconCalendar, IconBook, IconTag, IconSheet, IconWallet, IconCoins, IconClipboard, IconMegaphone, IconMessage, IconShield, IconTerminal, IconLogout, IconX } from './icons.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';

const ALL_NAV_ITEMS = [
  { key: 'overview', navKey: 'overview', Icon: IconGrid },
  { key: 'students', navKey: 'students', Icon: IconUsers },
  { key: 'tariffs', navKey: 'tariffs', Icon: IconWallet },
  { key: 'finance', navKey: 'finance', Icon: IconCoins },
  { key: 'myreport', navKey: 'myreport', Icon: IconSheet },
  { key: 'groups', navKey: 'groups', Icon: IconCalendar },
  { key: 'lessons', navKey: 'lessons', Icon: IconBook },
  { key: 'topics', navKey: 'topics', Icon: IconTag },
  { key: 'lessonplans', navKey: 'lessonplans', Icon: IconSheet },
  { key: 'homework', navKey: 'homework', Icon: IconClipboard },
  { key: 'events', navKey: 'events', Icon: IconMegaphone },
  { key: 'messages', navKey: 'messages', Icon: IconMessage },
  { key: 'team', navKey: 'team', Icon: IconShield },
  { key: 'logs', navKey: 'logs', Icon: IconTerminal },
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

export default function Sidebar({ active, onNavigate, allowedPages, open, onClose }) {
  const { user, role, logout } = useAuth();
  const { t } = useLanguage();
  const items = ALL_NAV_ITEMS.filter((item) => allowedPages.includes(item.key));

  return (
    <>
      <div className="rail__backdrop" data-open={open} onClick={onClose} />
      <nav className="rail" aria-label="Primary" data-open={open}>
        <div className="rail__brand">
          <img src="/logo.jpg" alt="" className="rail__mark" />
          <div className="rail__word">TOSHQONDIY ACADEMY</div>
          <button className="rail__close" aria-label={t('common.close')} onClick={onClose}>
            <IconX />
          </button>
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
            <div className="rail__role">{role?.name}</div>
          </div>
          <button className="rail__logout" aria-label={t('common.logOut')} title={t('common.logOut')} onClick={logout}>
            <IconLogout />
          </button>
        </div>
      </nav>
    </>
  );
}
