import { IconSearch, IconBell, IconSun, IconMoon, IconMenu } from './icons.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useTheme } from '../theme/ThemeContext.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';

export default function Topbar({ title, onMenuClick }) {
  const { t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return (
    <header className="topbar">
      <button className="iconbtn topbar__menu" aria-label={t('common.openMenu')} onClick={onMenuClick}>
        <IconMenu />
      </button>
      <div className="topbar__heading">
        <p className="topbar__eyebrow">{t('topbar.dateLabel')}</p>
        <h1 className="topbar__title">{title}</h1>
      </div>
      <div className="topbar__spacer" />
      <label className="search">
        <IconSearch />
        <input type="text" placeholder={t('topbar.searchPlaceholder')} />
      </label>
      <LanguageSwitcher />
      <button className="iconbtn" aria-label="Toggle dark mode" onClick={toggleTheme}>
        {isDark ? <IconSun /> : <IconMoon />}
      </button>
      <button className="iconbtn" aria-label="Notifications">
        <IconBell />
        <span className="iconbtn__dot" />
      </button>
    </header>
  );
}
