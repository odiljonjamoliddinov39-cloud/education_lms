import { useApiList } from './hooks/useApiList.js';
import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Overview from './pages/Overview.jsx';
import Students from './pages/Students.jsx';
import TariffPlanning from './pages/TariffPlanning.jsx';
import Finance from './pages/Finance.jsx';
import MyReport from './pages/MyReport.jsx';
import Groups from './pages/Groups.jsx';
import Lessons from './pages/Lessons.jsx';
import Topics from './pages/Topics.jsx';
import LessonPlans from './pages/LessonPlans.jsx';
import Homework from './pages/Homework.jsx';
import Events from './pages/Events.jsx';
import Messages from './pages/Messages.jsx';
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
  tariffs: { navKey: 'tariffs', Component: TariffPlanning },
  finance: { navKey: 'finance', Component: Finance },
  myreport: { navKey: 'myreport', Component: MyReport },
  groups: { navKey: 'groups', Component: Groups },
  lessons: { navKey: 'lessons', Component: Lessons },
  topics: { navKey: 'topics', Component: Topics },
  lessonplans: { navKey: 'lessonplans', Component: LessonPlans },
  homework: { navKey: 'homework', Component: Homework },
  events: { navKey: 'events', Component: Events },
  messages: { navKey: 'messages', Component: Messages },
  team: { navKey: 'team', Component: Team },
  logs: { navKey: 'logs', Component: Logs },
};

function Dashboard() {
  const { role } = useAuth();
  const { t } = useLanguage();
  const { items: sharedPlans, refresh: refreshSharedPlans } = useApiList('/plan-collections');
  const allowedPages = pagesFor(role);
  if (sharedPlans.length && !allowedPages.includes('lessonplans')) allowedPages.push('lessonplans');
  useEffect(() => { const timer = setInterval(refreshSharedPlans, 30000); window.addEventListener('focus', refreshSharedPlans); return () => { clearInterval(timer); window.removeEventListener('focus', refreshSharedPlans); }; }, [refreshSharedPlans]);
  const [active, setActive] = useState(() => defaultPageFor(role));
  const [navOpen, setNavOpen] = useState(false);
  const [messagesTarget, setMessagesTarget] = useState(null);
  const [studentsFilterTarget, setStudentsFilterTarget] = useState(null);
  const [studentsAction, setStudentsAction] = useState(null);
  const [searchTarget, setSearchTarget] = useState(null);

  useEffect(() => {
    if (!canAccess(role, active) && !(active === 'lessonplans' && sharedPlans.length)) setActive(defaultPageFor(role));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, sharedPlans]);

  const { navKey, Component } = PAGES[active] ?? PAGES[defaultPageFor(role)];

  function navigate(key) {
    setActive(key);
    setNavOpen(false);
  }

  // Lets a page (e.g. the Students page's message button) jump straight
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

  // The top bar's "Add student": the Students page opens with its add form.
  function openAddStudent() {
    setStudentsAction('add');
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
          <Topbar title={t(`nav.${navKey}`)} home={active === 'overview'} onMenuClick={() => setNavOpen(true)} openConversation={openConversation} onNavigate={navigate} onSearchSelect={openSearchResult} onAddStudent={openAddStudent} />
          <Component
            openConversation={openConversation}
            initialConversationId={active === 'messages' ? messagesTarget : null}
            onConsumeInitialConversation={() => setMessagesTarget(null)}
            openStudentsFilter={openStudentsFilter}
            initialFilter={active === 'students' ? studentsFilterTarget : null}
            onConsumeInitialFilter={() => setStudentsFilterTarget(null)}
            initialAction={active === 'students' ? studentsAction : null}
            onConsumeInitialAction={() => setStudentsAction(null)}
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
