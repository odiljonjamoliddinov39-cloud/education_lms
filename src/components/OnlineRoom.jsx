import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';

// The online lesson inside the dashboard: Jitsi's IFrame API, loaded from the academy's own Jitsi domain. Pre-join page and deep
// linking are off (no pop-up asking to open the Jitsi app) and the toolbar is kept small.
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const found = document.querySelector(`script[data-jitsi="${src}"]`);
    if (found) { if (window.JitsiMeetExternalAPI) resolve(); else found.addEventListener('load', resolve); return; }
    const el = document.createElement('script');
    el.src = src; el.async = true; el.dataset.jitsi = src;
    el.onload = resolve; el.onerror = () => reject(new Error('script'));
    document.head.appendChild(el);
  });
}

export default function OnlineRoom({ lessonId, title, canEnd, onClose, onEnd }) {
  const { tr } = useLanguage();
  const o = tr.online;
  const box = useRef(null);
  const [join, setJoin] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let jitsi = null; let cancelled = false;
    (async () => {
      try {
        const j = await api(`/lessons/${lessonId}/online/token`);
        if (cancelled) return;
        setJoin(j);
        await loadScript(`https://${j.domain}/external_api.js`);
        if (cancelled || !box.current) return;
        jitsi = new window.JitsiMeetExternalAPI(j.domain, {
          roomName: j.room, jwt: j.jwt, parentNode: box.current, width: '100%', height: '100%',
          userInfo: { displayName: j.displayName },
          configOverwrite: { prejoinConfig: { enabled: false }, prejoinPageEnabled: false, disableDeepLinking: true, toolbarButtons: ['microphone', 'camera', 'desktop', 'chat', 'raisehand', 'tileview', 'participants-pane', 'hangup'] },
          interfaceConfigOverwrite: { MOBILE_APP_PROMO: false, SHOW_JITSI_WATERMARK: false },
        });
        jitsi.addListener('readyToClose', onClose);
      } catch (e) {
        if (!cancelled) setError(e.message === 'script' ? o.scriptFailed : e.message);
      }
    })();
    return () => { cancelled = true; try { jitsi?.dispose(); } catch { /* already gone */ } };
  }, [lessonId]); // eslint-disable-line react-hooks/exhaustive-deps

  return createPortal(
    <div className="online-room" data-testid="online-room">
      <div className="online-room__bar">
        <b>{title}</b>
        <span className="online-room__actions">
          {join && <a className="btn btn--ghost btn--sm" href={join.url} target="_blank" rel="noreferrer" data-testid="online-browser">{o.openBrowser}</a>}
          {canEnd && <button type="button" className="btn btn--sm" data-testid="online-end" onClick={onEnd}>{o.end}</button>}
          <button type="button" className="btn btn--ghost btn--sm" data-testid="online-leave" onClick={onClose}>{o.leave}</button>
        </span>
      </div>
      {error && <div className="login__error" data-testid="online-error">{error}</div>}
      {!join && !error && <div className="section__note" style={{ padding: 16 }}>{tr.finance.loading}</div>}
      <div className="online-room__frame" ref={box} />
    </div>,
    document.body,
  );
}
