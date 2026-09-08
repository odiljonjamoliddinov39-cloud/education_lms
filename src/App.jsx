import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Overview from './pages/Overview.jsx';
import Students from './pages/Students.jsx';
import Groups from './pages/Groups.jsx';
import Parents from './pages/Parents.jsx';
import Lessons from './pages/Lessons.jsx';
import Homework from './pages/Homework.jsx';
import Ratings from './pages/Ratings.jsx';
import Messages from './pages/Messages.jsx';
import Team from './pages/Team.jsx';
import Login from './pages/Login.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import { useLanguage } from './i18n/LanguageContext.jsx';
import { pagesFor, canAccess, defaultPageFor } from './roles.js';

const PAGES = {
  overview: { navKey: 'overview', Component: Overview },
  students: { navKey: 'students', Component: Students },
  groups: { navKey: 'groups', Component: Groups },
  parents: { navKey: 'parents', Component: Parents },
  lessons: { navKey: 'lessons', Component: Lessons },
  homework: { navKey: 'homework', Component: Homework },
  ratings: { navKey: 'ratings', Component: Ratings },
  messages: { navKey: 'messages', Component: Messages },
  team: { navKey: 'team', Component: Team },
};

function Dashboard() {
  const { role } = useAuth();
  const { t } = useLanguage();
  const allowedPages = pagesFor(role);
  const [active, setActive] = useState(() => defaultPageFor(role));
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    if (!canAccess(role, active)) setActive(defaultPageFor(role));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const { navKey, Component } = PAGES[active] ?? PAGES[defaultPageFor(role)];

  function navigate(key) {
    setActive(key);
    setNavOpen(false);
  }

  return (
    <div className="app">
      <Sidebar active={active} onNavigate={navigate} allowedPages={allowedPages} open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="main">
        <Topbar title={t(`nav.${navKey}`)} onMenuClick={() => setNavOpen(true)} />
        <Component />
      </div>
    </div>
  );
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Login />;
  return <Dashboard />;
}
