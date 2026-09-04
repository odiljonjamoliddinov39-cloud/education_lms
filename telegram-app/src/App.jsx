import { useEffect, useState } from 'react';
import { initWebApp, getInitData } from './telegram.js';
import { authenticate, setToken } from './api.js';
import { useLanguage } from './i18n/LanguageContext.jsx';
import LangToggle from './components/LangToggle.jsx';
import Unlinked from './pages/Unlinked.jsx';
import ParentView from './pages/ParentView.jsx';
import StudentView from './pages/StudentView.jsx';

export default function App() {
  const { t } = useLanguage();
  const [state, setState] = useState({ status: 'loading', role: null });

  function signIn() {
    setState({ status: 'loading', role: null });
    initWebApp();
    const initData = getInitData();

    if (!initData) {
      setState({ status: 'no-init-data', role: null });
      return;
    }

    authenticate(initData)
      .then((res) => {
        setToken(res.token);
        setState({ status: 'ready', role: res.role });
      })
      .catch((err) => {
        setToken(null);
        if (err.status === 404) {
          setState({ status: 'unlinked', role: null });
        } else {
          setState({ status: 'error', role: null, message: err.message });
        }
      });
  }

  useEffect(() => {
    signIn();
  }, []);

  return (
    <div className="app">
      <div className="topbar">
        <span className="brand">Toshqondiy Academy</span>
        <LangToggle />
      </div>

      {state.status === 'loading' && (
        <div className="center-screen"><p className="muted">{t('common.loading')}</p></div>
      )}

      {state.status === 'no-init-data' && (
        <div className="center-screen">
          <h2>Toshqondiy Academy</h2>
          <p className="muted" style={{ margin: 0, maxWidth: 320 }}>{t('common.openInTelegram')}</p>
        </div>
      )}

      {state.status === 'unlinked' && <Unlinked />}

      {state.status === 'error' && (
        <div className="center-screen">
          <p className="muted">{state.message || t('common.errorGeneric')}</p>
          <button className="retry" onClick={signIn}>{t('common.retry')}</button>
        </div>
      )}

      {state.status === 'ready' && state.role === 'parent' && <ParentView />}
      {state.status === 'ready' && state.role === 'student' && <StudentView />}
    </div>
  );
}
