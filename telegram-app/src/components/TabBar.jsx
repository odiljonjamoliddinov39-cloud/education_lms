import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconHome, IconLessons, IconHomework, IconChat, IconUser } from './icons.jsx';

// The student's bottom navigation: Home, Lessons, Homework, Chat (with the unread badge) and Profile.
const TABS = [['home', IconHome], ['lessons', IconLessons], ['homework', IconHomework], ['chat', IconChat], ['profile', IconUser]];

export default function TabBar({ view, onChange, unread }) {
  const { t } = useLanguage();
  return (
    <nav className="tabbar" aria-label="Main" data-testid="tabbar">
      {TABS.map(([key, Icon]) => (
        <button key={key} type="button" className="tabbar__item" data-active={view === key} data-testid={`tab-${key}`} aria-current={view === key ? 'page' : undefined} onClick={() => onChange(key)}>
          <span className="tabbar__icon"><Icon />{key === 'chat' && unread > 0 && <i className="tabbar__badge">{unread > 9 ? '9+' : unread}</i>}</span>
          <span>{t(`tabs.${key}`)}</span>
        </button>
      ))}
    </nav>
  );
}
