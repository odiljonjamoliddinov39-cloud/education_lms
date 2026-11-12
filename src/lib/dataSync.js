import { useEffect, useRef } from 'react';

// Keeps what is on screen in step with the server.
//
//  - After any change this browser makes, every list on screen is fetched again
//    (notifyDataChanged, called from api() after a successful write).
//  - When the tab becomes visible again or the window is focused, and every
//    LIVE_INTERVAL_MS while it is visible, lists are fetched again so changes
//    other people make show up without a page refresh.
//
// A refresh function passed to useLiveRefresh is called with { background: true }
// so a failed background fetch keeps the data already shown instead of
// flashing an error.

export const LIVE_INTERVAL_MS = Number(import.meta.env.VITE_LIVE_REFRESH_MS) || 30000;

const listeners = new Set();
let timer = null;

// Debounced: a burst of changes (ticking attendance for a class) refreshes once.
export function notifyDataChanged() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const fn of [...listeners]) fn();
  }, 150);
}

export function useLiveRefresh(refresh, { interval = LIVE_INTERVAL_MS } = {}) {
  const ref = useRef(refresh);
  ref.current = refresh;
  useEffect(() => {
    const run = () => {
      if (document.visibilityState === 'visible') ref.current?.({ background: true });
    };
    listeners.add(run);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('focus', run);
    const id = interval ? setInterval(run, interval) : null;
    return () => {
      listeners.delete(run);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('focus', run);
      if (id) clearInterval(id);
    };
  }, [interval]);
}
