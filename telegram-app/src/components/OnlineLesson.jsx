import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { getWebApp } from '../telegram.js';

// Joins a running online lesson. The embedded page is tried first; camera and microphone access inside Telegram's own view is
// not reliable, so "Open in browser" is always there as the fallback (Telegram.WebApp.openLink opens the system browser).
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

export function openInBrowser(url) {
  const webApp = getWebApp();
  if (webApp?.openLink) webApp.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

export default function OnlineLesson({ lessonId, title, tokenPath, onClose }) {
  const { t } = useLanguage();
  const box = useRef(null);
  const [join, setJoin] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let api_ = null; let cancelled = false;
    (async () => {
      try {
        const j = await api(tokenPath);
        if (cancelled) return;
        setJoin(j);
        await loadScript(`https://${j.domain}/external_api.js`);
        if (cancelled || !box.current) return;
        api_ = new window.JitsiMeetExternalAPI(j.domain, {
          roomName: j.room, jwt: j.jwt, parentNode: box.current, width: '100%', height: '100%',
          userInfo: { displayName: j.displayName },
          configOverwrite: { prejoinConfig: { enabled: false }, prejoinPageEnabled: false, disableDeepLinking: true, startWithAudioMuted: true, toolbarButtons: ['microphone', 'camera', 'chat', 'raisehand', 'tileview', 'hangup'] },
          interfaceConfigOverwrite: { MOBILE_APP_PROMO: false, SHOW_JITSI_WATERMARK: false },
        });
        api_.addListener('readyToClose', onClose);
      } catch (e) {
        if (!cancelled) setError(e.message === 'script' ? t('online.scriptFailed') : (e.message || t('common.errorGeneric')));
      }
    })();
    return () => { cancelled = true; try { api_?.dispose(); } catch { /* already gone */ } };
  }, [lessonId, tokenPath]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="online" data-testid="online-lesson">
      <div className="online__bar">
        <b className="online__title">{title}</b>
        <span className="online__actions">
          {join && <button type="button" className="file-btn" data-testid="online-browser" onClick={() => openInBrowser(join.url)}>{t('online.openBrowser')}</button>}
          <button type="button" className="file-btn" onClick={onClose}>{t('online.leave')}</button>
        </span>
      </div>
      {error && <div className="upload-error" data-testid="online-error">{error}</div>}
      {!join && !error && <div className="empty-state">{t('common.loading')}</div>}
      <div className="online__frame" ref={box} />
      {join && <div className="muted online__hint">{t('online.hint')}</div>}
    </div>
  );
}
