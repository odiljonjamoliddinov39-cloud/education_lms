import { useEffect, useState } from 'react';
import { useWebphone } from '../telephony/WebphoneContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconPhone, IconMic, IconX } from './icons.jsx';

function useDuration(startedAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  if (!startedAt) return '0:00';
  const total = Math.max(0, Math.floor((now - startedAt) / 1000));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function CallPanel() {
  const { call, hangUp, toggleMute } = useWebphone();
  const { tr } = useLanguage();
  const cp = tr.call;
  const duration = useDuration(call?.startedAt);

  if (!call) return null;

  const statusLabel = {
    connecting: cp.connecting,
    ringing: cp.ringing,
    active: cp.active(duration),
    ended: cp.ended,
    failed: call.error || cp.failed,
    fallback: cp.fallback,
  }[call.status];

  const isLive = call.status === 'connecting' || call.status === 'ringing' || call.status === 'active';

  return (
    <div className="call-panel" data-status={call.status}>
      <div className="call-panel__icon">
        <IconPhone />
      </div>
      <div className="call-panel__body">
        <div className="call-panel__who">{call.label || call.phone}</div>
        <div className="call-panel__status">{statusLabel}</div>
      </div>
      {isLive && (
        <div className="call-panel__actions">
          <button
            type="button"
            className="iconbtn"
            title={call.muted ? cp.unmute : cp.mute}
            data-active={call.muted}
            onClick={toggleMute}
          >
            <IconMic />
          </button>
          <button type="button" className="iconbtn iconbtn--danger" title={cp.hangUp} onClick={hangUp}>
            <IconX />
          </button>
        </div>
      )}
    </div>
  );
}
