import { createContext, useCallback, useContext, useRef, useState } from 'react';
import JsSIP from 'jssip';
import { api, ApiError } from '../api.js';

const WebphoneContext = createContext(null);

// Two calling modes share the same floating status panel:
//  - 'microsip' (current default): every call goes through the REST
//    click-to-call API, which rings the staff member's MicroSIP extension
//    first, then bridges to the external number.
//  - browser calling (JsSIP, direct WebRTC over Utel's wss://…:8089
//    socket) is fully built below and tested working, but disabled for
//    now — flip BROWSER_CALLING_ENABLED to true to re-enable it without
//    rebuilding anything.
const BROWSER_CALLING_ENABLED = false;

// JsSIP retries a failed WebSocket connection internally instead of
// promptly firing 'registrationFailed', so without our own deadline the
// call panel would sit on "Connecting…" forever if Utel's WSS endpoint is
// ever unreachable (wrong domain, firewall, server down) — confirmed by
// testing against an unreachable host directly.
const CONNECT_TIMEOUT_MS = 8000;

// Utel's /socket/info response shape isn't documented beyond "parameters
// needed for the socket connection" — this pulls out ICE/TURN server info
// under whatever field name it turns out to use, since MicroSIP (plain
// SIP, no WebRTC) never needed one but a browser call might.
function extractIceServers(socketInfo) {
  if (!socketInfo || socketInfo.error) return null;
  const raw = socketInfo.result ?? socketInfo.data ?? socketInfo;
  const candidates = raw.ice_servers ?? raw.iceServers ?? raw.turn_servers ?? raw.turnServers;
  if (Array.isArray(candidates) && candidates.length) {
    return candidates.map((s) => ({
      urls: s.urls ?? s.url ?? s.uri,
      username: s.username ?? s.user,
      credential: s.credential ?? s.password ?? s.credentials,
    }));
  }
  const turnUrl = raw.turn_server ?? raw.turnServer ?? raw.turn?.url ?? raw.turn?.uri;
  if (turnUrl) {
    return [
      {
        urls: turnUrl,
        username: raw.turn_username ?? raw.turnUsername ?? raw.turn?.username,
        credential: raw.turn_password ?? raw.turnPassword ?? raw.turn?.password ?? raw.turn?.credential,
      },
    ];
  }
  return null;
}

export function WebphoneProvider({ children }) {
  const [call, setCall] = useState(null);
  const uaRef = useRef(null);
  const sessionRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const connectTimeoutRef = useRef(null);

  const clearConnectTimeout = useCallback(() => {
    if (connectTimeoutRef.current) {
      clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
  }, []);

  const teardown = useCallback(
    (status, error) => {
      clearConnectTimeout();
      try {
        sessionRef.current?.terminate();
      } catch {
        // Already gone.
      }
      try {
        uaRef.current?.stop();
      } catch {
        // Already gone.
      }
      sessionRef.current = null;
      uaRef.current = null;
      setCall((c) => (c ? { ...c, status, error } : c));
      setTimeout(() => setCall((c) => (c?.status === status ? null : c)), status === 'failed' ? 5000 : 1500);
    },
    [clearConnectTimeout]
  );

  const startCall = useCallback(
    async (phone, label) => {
      if (!phone) return;
      setCall((current) => (current && !['ended', 'failed', 'fallback'].includes(current.status) ? current : { status: 'connecting', phone, label, startedAt: null, muted: false }));

      if (!BROWSER_CALLING_ENABLED) {
        try {
          await api('/telephony/call', { method: 'POST', body: { phone } });
          setCall({ status: 'fallback', phone, label });
          setTimeout(() => setCall(null), 3000);
        } catch (err) {
          const message = err instanceof ApiError ? err.message : 'Could not start the call';
          setCall({ status: 'failed', phone, label, error: message });
          setTimeout(() => setCall(null), 5000);
        }
        return;
      }

      let creds;
      try {
        creds = await api('/telephony/sip-credentials');
      } catch (err) {
        // No browser-calling credentials set up for this account — fail
        // clearly instead of falling back to ringing the extension's
        // MicroSIP line, which can be a real person's phone at an
        // unexpected time.
        const message = err instanceof ApiError ? err.message : 'Could not start the call';
        setCall({ status: 'failed', phone, label, error: message });
        setTimeout(() => setCall(null), 5000);
        return;
      }

      console.log('[webphone] socket/info from Utel:', creds.socketInfo);
      const iceServers = extractIceServers(creds.socketInfo);
      console.log('[webphone] ICE servers in use:', iceServers || '(none found — using browser defaults)');

      const socket = new JsSIP.WebSocketInterface(creds.wsUri);
      const ua = new JsSIP.UA({
        sockets: [socket],
        uri: `sip:${creds.extension}@${creds.domain}`,
        password: creds.password,
        register: true,
      });
      uaRef.current = ua;

      ua.on('registrationFailed', () => {
        teardown('failed', 'Could not register your phone line — check your SIP password in Team & Roles');
      });

      ua.on('registered', () => {
        clearConnectTimeout();
        const session = ua.call(`sip:${phone}@${creds.domain}`, {
          mediaConstraints: { audio: true, video: false },
          ...(iceServers ? { pcConfig: { iceServers } } : {}),
        });
        sessionRef.current = session;

        session.on('peerconnection', (e) => {
          e.peerconnection.addEventListener('track', (event) => {
            if (remoteAudioRef.current) remoteAudioRef.current.srcObject = event.streams[0];
          });
        });
        session.on('progress', () => setCall((c) => (c ? { ...c, status: 'ringing' } : c)));
        session.on('confirmed', () => setCall((c) => (c ? { ...c, status: 'active', startedAt: c.startedAt || Date.now() } : c)));
        session.on('ended', () => teardown('ended'));
        session.on('failed', (e) => teardown('failed', e?.cause || 'Call failed'));
      });

      ua.start();
      connectTimeoutRef.current = setTimeout(() => {
        teardown('failed', 'Could not connect — check the domain and your SIP password');
      }, CONNECT_TIMEOUT_MS);
    },
    [teardown, clearConnectTimeout]
  );

  const hangUp = useCallback(() => teardown('ended'), [teardown]);

  const toggleMute = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    setCall((c) => {
      if (!c) return c;
      const nextMuted = !c.muted;
      if (nextMuted) session.mute({ audio: true });
      else session.unmute({ audio: true });
      return { ...c, muted: nextMuted };
    });
  }, []);

  return (
    <WebphoneContext.Provider value={{ call, startCall, hangUp, toggleMute }}>
      {children}
      <audio ref={remoteAudioRef} autoPlay />
    </WebphoneContext.Provider>
  );
}

export function useWebphone() {
  const ctx = useContext(WebphoneContext);
  if (!ctx) throw new Error('useWebphone must be used within WebphoneProvider');
  return ctx;
}
