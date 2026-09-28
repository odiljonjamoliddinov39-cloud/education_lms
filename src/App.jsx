import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Overview from './pages/Overview.jsx';
import Students from './pages/Students.jsx';
import Groups from './pages/Groups.jsx';
import Parents from './pages/Parents.jsx';
import Lessons from './pages/Lessons.jsx';
import Homework from './pages/Homework.jsx';
import Events from './pages/Events.jsx';
import Messages from './pages/Messages.jsx';
import Online from './pages/Online.jsx';
import Team from './pages/Team.jsx';
import Logs from './pages/Logs.jsx';
import Login from './pages/Login.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import { useLanguage } from './i18n/LanguageContext.jsx';
import { pagesFor, canAccess, defaultPageFor } from './roles.js';
import { WebphoneProvider } from './telephony/WebphoneContext.jsx';
import CallPanel from './components/CallPanel.jsx';

const PAGES = {
  overview: { navKey: 'overview', Component: Overview },
  students: { navKey: 'students', Component: Students },
  groups: { navKey: 'groups', Component: Groups },
  parents: { navKey: 'parents', Component: Parents },
  lessons: { navKey: 'lessons', Component: Lessons },
  homework: { navKey: 'homework', Component: Homework },
  events: { navKey: 'events', Component: Events },
  messages: { navKey: 'messages', Component: Messages },
  online: { navKey: 'online', Component: Online },
  team: { navKey: 'team', Component: Team },
  logs: { navKey: 'logs', Component: Logs },
};

function Dashboard() {
  const { role } = useAuth();
  const { t } = useLanguage();
  const allowedPages = pagesFor(role);
  const [active, setActive] = useState(() => defaultPageFor(role));
  const [navOpen, setNavOpen] = useState(false);
  const [messagesTarget, setMessagesTarget] = useState(null);
  const [studentsFilterTarget, setStudentsFilterTarget] = useState(null);
  const [searchTarget, setSearchTarget] = useState(null);

  useEffect(() => {
    if (!canAccess(role, active)) setActive(defaultPageFor(role));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const { navKey, Component } = PAGES[active] ?? PAGES[defaultPageFor(role)];

  function navigate(key) {
    setActive(key);
    setNavOpen(false);
  }

  // Lets a page (e.g. the Parents page's message button) jump straight
  // into a specific conversation instead of only being reachable from
  // the Messages page's own conversation list.
  function openConversation(conversationId) {
    setMessagesTarget(conversationId);
    navigate('messages');
  }

  // Lets the Overview stat tiles jump straight to the Students page with
  // the matching payment-status filter already applied, instead of
  // landing on the unfiltered list and making staff click again.
  function openStudentsFilter(filterKey) {
    setStudentsFilterTarget(filterKey);
    navigate('students');
  }

  // Lets the topbar search jump straight to a matched student/group/lesson
  // and have that page scroll to and briefly highlight the exact record.
  function openSearchResult(type, id) {
    if (type === 'students') setStudentsFilterTarget('all');
    setSearchTarget({ type, id });
    navigate(type);
  }

  return (
    <WebphoneProvider>
      <div className="app">
        <Sidebar active={active} onNavigate={navigate} allowedPages={allowedPages} open={navOpen} onClose={() => setNavOpen(false)} />
        <div className="main">
          <Topbar title={t(`nav.${navKey}`)} onMenuClick={() => setNavOpen(true)} openConversation={openConversation} onNavigate={navigate} onSearchSelect={openSearchResult} />
          <Component
            openConversation={openConversation}
            initialConversationId={active === 'messages' ? messagesTarget : null}
            onConsumeInitialConversation={() => setMessagesTarget(null)}
            openStudentsFilter={openStudentsFilter}
            initialFilter={active === 'students' ? studentsFilterTarget : null}
            onConsumeInitialFilter={() => setStudentsFilterTarget(null)}
            onNavigate={navigate}
            initialHighlightId={active === searchTarget?.type ? searchTarget?.id : null}
            onConsumeInitialHighlight={() => setSearchTarget(null)}
          />
        </div>
      </div>
      <CallPanel />
    </WebphoneProvider>
  );
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Login />;
  return <Dashboard />;
}
