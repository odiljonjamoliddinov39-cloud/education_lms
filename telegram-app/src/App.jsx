import { useEffect, useState } from 'react';
import { initWebApp, getInitData } from './telegram.js';
import { whoami, setToken, getToken, api } from './api.js';
import { useLanguage } from './i18n/LanguageContext.jsx';
import LangToggle from './components/LangToggle.jsx';
import Splash from './components/Splash.jsx';
import Register from './pages/Register.jsx';
import Login from './pages/Login.jsx';
import StudentView from './pages/StudentView.jsx';
import Chat from './pages/Chat.jsx';
import TabBar from './components/TabBar.jsx';

const SPLASH_MS = 5000;

export default function App() {
  const { t } = useLanguage();
  const [state, setState] = useState({ status: 'loading', role: null });
  const [view, setView] = useState('home');
  const [unread, setUnread] = useState(0);
  const [showSplash, setShowSplash] = useState(true);
  const [showEmailLogin, setShowEmailLogin] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setShowSplash(false), SPLASH_MS);
    return () => clearTimeout(id);
  }, []);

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

  // Links this account to the Telegram chat it's open in, so uploads can
  // push a notification there — best-effort and silent (no-ops outside an
  // actual Telegram chat, e.g. testing in a plain browser tab).
  useEffect(() => {
    if (state.status !== 'ready') return;
    const initData = getInitData();
    if (!initData) return;
    api('/telegram/link-chat', { method: 'POST', body: { initData } }).catch(() => {});
  }, [state.status]);

  // Background-polls the unread count so the chat icon carries a badge
  // even while the student is looking at their lessons, not chat.
  useEffect(() => {
    if (state.status !== 'ready') return undefined;
    let cancelled = false;
    function poll() {
      api('/telegram/conversation')
        .then((res) => { if (!cancelled) setUnread(res.unread); })
        .catch(() => {});
    }
    poll();
    const id = setInterval(poll, 8000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [state.status]);

  function handleLoginSuccess(res) {
    setToken(res.token);
    setState({ status: 'ready', role: res.role });
  }

  function logOut() {
    setToken(null);
    setState({ status: 'login', role: null });
    setView('home');
    setShowEmailLogin(false);
  }

  if (showSplash) return <Splash />;

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand-row">
          <span className="brand-avatar" aria-hidden="true">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="10" cy="7" r="3.2" />
              <path d="M3.6 17c.6-3.4 3.2-5.2 6.4-5.2s5.8 1.8 6.4 5.2" />
            </svg>
          </span>
          <span className="brand">Toshqondiy Academy</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <LangToggle />
          {state.status === 'ready' && state.role !== 'student' && (
            <button className="logout-btn" onClick={logOut}>{t('common.logOut')}</button>
          )}
        </div>
      </div>

      {state.status === 'loading' && (
        <div className="center-screen"><p className="muted">{t('common.loading')}</p></div>
      )}

      {state.status === 'login' && showEmailLogin && (
        <Login onSuccess={handleLoginSuccess} onBack={() => setShowEmailLogin(false)} />
      )}
      {state.status === 'login' && !showEmailLogin && (
        <Register onSuccess={handleLoginSuccess} onUseLogin={() => setShowEmailLogin(true)} />
      )}

      {state.status === 'ready' && view === 'chat' && <Chat onUnreadChange={setUnread} />}
      {state.status === 'ready' && view !== 'chat' && state.role === 'student' && <StudentView page={view} onLogOut={logOut} />}

      {/* Fixed to the viewport (not the scrolling page), bottom-right —
          same spot a chat widget sits on any normal site. */}
      {state.status === 'ready' && state.role === 'student' && <TabBar view={view} onChange={setView} unread={unread} />}
      {state.status === 'ready' && state.role !== 'student' && (
        <button
          className="chat-fab"
          onClick={() => setView((v) => (v === 'chat' ? 'home' : 'chat'))}
          aria-label={t('chat.title')}
          data-active={view === 'chat'}
        >
          💬
          {unread > 0 && <span className="chat-fab__badge">{unread > 9 ? '9+' : unread}</span>}
        </button>
      )}
    </div>
  );
}
