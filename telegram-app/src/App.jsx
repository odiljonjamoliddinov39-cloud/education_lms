import { useEffect, useState } from 'react';
import { initWebApp } from './telegram.js';
import { whoami, setToken, getToken } from './api.js';
import { useLanguage } from './i18n/LanguageContext.jsx';
import LangToggle from './components/LangToggle.jsx';
import Login from './pages/Login.jsx';
import ParentView from './pages/ParentView.jsx';
import StudentView from './pages/StudentView.jsx';

export default function App() {
  const { t } = useLanguage();
  const [state, setState] = useState({ status: 'loading', role: null });

  function restoreSession() {
    setState({ status: 'loading', role: null });
    initWebApp();
    if (!getToken()) {
      setState({ status: 'login', role: null });
      return;
    }
    whoami()
      .then((res) => setState({ status: 'ready', role: res.role }))
      .catch(() => {
        setToken(null);
        setState({ status: 'login', role: null });
      });
  }

  useEffect(() => {
    restoreSession();
  }, []);

  function handleLoginSuccess(res) {
    setToken(res.token);
    setState({ status: 'ready', role: res.role });
  }

  function logOut() {
    setToken(null);
    setState({ status: 'login', role: null });
  }

  return (
    <div className="app">
      <div className="topbar">
        <span className="brand">Toshqondiy Academy</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <LangToggle />
          {state.status === 'ready' && (
            <button className="logout-btn" onClick={logOut}>{t('common.logOut')}</button>
          )}
        </div>
      </div>

      {state.status === 'loading' && (
        <div className="center-screen"><p className="muted">{t('common.loading')}</p></div>
      )}

      {state.status === 'login' && <Login onSuccess={handleLoginSuccess} />}

      {state.status === 'ready' && state.role === 'parent' && <ParentView />}
      {state.status === 'ready' && state.role === 'student' && <StudentView />}
    </div>
  );
}
