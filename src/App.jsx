import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Overview from './pages/Overview.jsx';
import Students from './pages/Students.jsx';
import Groups from './pages/Groups.jsx';
import Parents from './pages/Parents.jsx';
import Lessons from './pages/Lessons.jsx';
import Homework from './pages/Homework.jsx';
import Team from './pages/Team.jsx';
import Login from './pages/Login.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import { useLanguage } from './i18n/LanguageContext.jsx';
import { ROLE_PAGES, canAccess, defaultPageFor } from './roles.js';

const PAGES = {
  overview: { navKey: 'overview', Component: Overview },
  students: { navKey: 'students', Component: Students },
  groups: { navKey: 'groups', Component: Groups },
  parents: { navKey: 'parents', Component: Parents },
  lessons: { navKey: 'lessons', Component: Lessons },
  homework: { navKey: 'homework', Component: Homework },
  team: { navKey: 'team', Component: Team },
};

function Dashboard() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const allowedPages = ROLE_PAGES[user.role] ?? [];
  const [active, setActive] = useState(() => defaultPageFor(user.role));

  useEffect(() => {
    if (!canAccess(user.role, active)) setActive(defaultPageFor(user.role));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.role]);

  const { navKey, Component } = PAGES[active] ?? PAGES[defaultPageFor(user.role)];

  return (
    <div className="app">
      <Sidebar active={active} onNavigate={setActive} allowedPages={allowedPages} />
      <div className="main">
        <Topbar title={t(`nav.${navKey}`)} />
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
