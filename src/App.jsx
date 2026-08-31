import { useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Overview from './pages/Overview.jsx';
import Students from './pages/Students.jsx';
import Groups from './pages/Groups.jsx';
import Parents from './pages/Parents.jsx';
import Lessons from './pages/Lessons.jsx';
import Homework from './pages/Homework.jsx';

const PAGES = {
  overview: { title: 'Overview', Component: Overview },
  students: { title: 'Students & Payments', Component: Students },
  groups: { title: 'Groups & Timetables', Component: Groups },
  parents: { title: 'Parents', Component: Parents },
  lessons: { title: 'Lessons & Materials', Component: Lessons },
  homework: { title: 'Homework', Component: Homework },
};

export default function App() {
  const [active, setActive] = useState('overview');
  const { title, Component } = PAGES[active];

  return (
    <div className="app">
      <Sidebar active={active} onNavigate={setActive} />
      <div className="main">
        <Topbar title={title} eyebrow="Monday, November 4" />
        <Component />
      </div>
    </div>
  );
}
