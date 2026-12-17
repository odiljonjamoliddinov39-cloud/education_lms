import { useEffect, useMemo, useRef, useState } from 'react';
import { IconSearch, IconSun, IconMoon, IconMenu, IconPlus } from './icons.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useTheme } from '../theme/ThemeContext.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { useApiList } from '../hooks/useApiList.js';
import { canAccess } from '../roles.js';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import NotificationBell from './NotificationBell.jsx';

const MAX_RESULTS_PER_GROUP = 5;

function matchesQuery(value, q) {
  return typeof value === 'string' && value.toLowerCase().includes(q);
}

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

export default function Topbar({ title, home, onAddStudent, onMenuClick, openConversation, onNavigate, onSearchSelect }) {
  const { t, tr, lang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { role, user } = useAuth();
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const dateLabel = useTodayLabel(lang);

  const canSearchStudents = canAccess(role, 'students');
  const canSearchGroups = canAccess(role, 'groups');
  const canSearchLessons = canAccess(role, 'lessons');
  const { items: students, refresh: refreshStudents } = useApiList('/students');
  const { items: groups, refresh: refreshGroups } = useApiList('/groups');
  const { items: lessons, refresh: refreshLessons } = useApiList('/lessons');
  const groupName = (id) => groups.find((g) => g.id === id)?.name || '';

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    function onClickOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const studentMatches = canSearchStudents
      ? students.filter((s) => matchesQuery(s.name, q)).slice(0, MAX_RESULTS_PER_GROUP)
      : [];
    const groupMatches = canSearchGroups
      ? groups.filter((g) => matchesQuery(g.name, q) || matchesQuery(g.level, q)).slice(0, MAX_RESULTS_PER_GROUP)
      : [];
    const lessonMatches = canSearchLessons
      ? lessons.filter((l) => matchesQuery(l.topic, q) || matchesQuery(l.period, q) || matchesQuery(groupName(l.groupId), q)).slice(0, MAX_RESULTS_PER_GROUP)
      : [];
    return { studentMatches, groupMatches, lessonMatches };
  }, [query, students, groups, lessons, canSearchStudents, canSearchGroups, canSearchLessons]);

  const hasAnyResults = results && (results.studentMatches.length || results.groupMatches.length || results.lessonMatches.length);

  function selectResult(type, id) {
    setQuery('');
    setOpen(false);
    onSearchSelect?.(type, id);
  }

  return (
    <header className="topbar">
      <button className="iconbtn topbar__menu" aria-label={t('common.openMenu')} onClick={onMenuClick}>
        <IconMenu />
      </button>
      <div className="topbar__heading">
        <p className="topbar__eyebrow">{dateLabel}</p>
        <h1 className="topbar__title">{home && user?.name ? tr.dash.greeting(new Date().getHours(), user.name.split(/\s+/)[0]) : title}</h1>
      </div>
      <div className="topbar__spacer" />
      <div className="search" ref={searchRef}>
        <label className="search__field">
          <IconSearch />
          <input
            type="text"
            placeholder={t('topbar.searchPlaceholder')}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
            // The lists were loaded when you signed in: fetch them again when you start searching,
            // so new students and switched-off groups are reflected.
            onFocus={() => { setOpen(true); refreshStudents(); refreshGroups(); refreshLessons(); }}
          />
        </label>
        {open && results && (
          <div className="search__results">
            {!hasAnyResults && <div className="search__empty">{tr.topbar.searchNoResults(query.trim())}</div>}
            {results.studentMatches.length > 0 && (
              <div className="search__group">
                <div className="search__group-title">{t('nav.students')}</div>
                {results.studentMatches.map((s) => (
                  <button key={s.id} className="search__result" onClick={() => selectResult('students', s.id)}>
                    <span className="search__result-title">{s.name}</span>
                  </button>
                ))}
              </div>
            )}
            {results.groupMatches.length > 0 && (
              <div className="search__group">
                <div className="search__group-title">{t('nav.groups')}</div>
                {results.groupMatches.map((g) => (
                  <button key={g.id} className="search__result" onClick={() => selectResult('groups', g.id)}>
                    <span className="search__result-title">{g.name}</span>
                    <span className="search__result-meta">{g.level}</span>
                  </button>
                ))}
              </div>
            )}
            {results.lessonMatches.length > 0 && (
              <div className="search__group">
                <div className="search__group-title">{t('nav.lessons')}</div>
                {results.lessonMatches.map((l) => (
                  <button key={l.id} className="search__result" onClick={() => selectResult('lessons', l.id)}>
                    <span className="search__result-title">{l.topic}</span>
                    <span className="search__result-meta">{groupName(l.groupId)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <LanguageSwitcher />
      <button className="iconbtn" aria-label="Toggle dark mode" onClick={toggleTheme}>
        {isDark ? <IconSun /> : <IconMoon />}
      </button>
      <NotificationBell openConversation={openConversation} onNavigate={onNavigate} />
      {canSearchStudents && onAddStudent && (
        <button type="button" className="btn btn--primary topbar__add" data-testid="topbar-add-student" onClick={onAddStudent}>
          <IconPlus /> <span>{tr.dash.addStudent}</span>
        </button>
      )}
    </header>
  );
}
