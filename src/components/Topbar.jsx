import { useEffect, useState } from 'react';
import { IconSearch, IconSun, IconMoon, IconMenu } from './icons.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useTheme } from '../theme/ThemeContext.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import NotificationBell from './NotificationBell.jsx';

// Hand-rolled instead of Intl.DateTimeFormat(locale, …) — browsers ship
// incomplete ICU locale data for 'uz', so letting the engine resolve it
// silently produces garbage (seen in real testing: "M09 8, Tue" instead
// of a real Uzbek date). Plain arrays are correct everywhere.
const WEEKDAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ru: ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'],
  uz: ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'],
};
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  uz: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
};

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatDateLabel(date, lang) {
  const weekday = capitalize((WEEKDAYS[lang] || WEEKDAYS.en)[date.getDay()]);
  const month = (MONTHS[lang] || MONTHS.en)[date.getMonth()];
  const day = date.getDate();
  if (lang === 'en') return `${weekday}, ${month} ${day}`;
  if (lang === 'uz') return `${weekday}, ${day}-${month}`;
  return `${weekday}, ${day} ${month}`;
}

// Today's real date, not a hardcoded placeholder — recomputed every
// minute so a dashboard left open overnight still rolls over correctly.
function useTodayLabel(lang) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);
  return formatDateLabel(now, lang);
}

export default function Topbar({ title, onMenuClick, openConversation, onNavigate }) {
  const { t, lang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const dateLabel = useTodayLabel(lang);
  return (
    <header className="topbar">
      <button className="iconbtn topbar__menu" aria-label={t('common.openMenu')} onClick={onMenuClick}>
        <IconMenu />
      </button>
      <div className="topbar__heading">
        <p className="topbar__eyebrow">{dateLabel}</p>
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
      <NotificationBell openConversation={openConversation} onNavigate={onNavigate} />
    </header>
  );
}
