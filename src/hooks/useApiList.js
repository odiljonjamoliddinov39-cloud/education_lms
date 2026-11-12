import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useLiveRefresh } from '../lib/dataSync.js';

// Backs a CRUD page with a live collection from the API.
// Expects the endpoint to return { items: [...] }.
//
// The list stays current by itself: it is fetched again after any change made
// in this browser, when the tab is shown again, and every half minute while
// visible (see lib/dataSync.js), so nobody has to refresh the page.
export function useApiList(path) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Only the very first fetch should show the page's "Loading…" state —
  // pages swap their whole list out for that placeholder while loading is
  // true, which collapses the page's height and resets scroll. Refreshing
  // after a save, or on a background poll, must update the list in place
  // instead, or every edit (and every poll tick) would scroll the page
  // back to the top.
  const loadedOnce = useRef(false);
  // Answers can arrive out of order; only the newest request may update the list.
  const seq = useRef(0);
  // What is on screen, so an unchanged answer does not re-render the whole page.
  const shown = useRef('');

  const refresh = useCallback(async (opts) => {
    const background = Boolean(opts && opts.background);
    const mine = ++seq.current;
    if (!loadedOnce.current && !background) setLoading(true);
    try {
      const { items: next } = await api(path);
      if (mine !== seq.current) return;
      const json = JSON.stringify(next);
      if (json !== shown.current) {
        shown.current = json;
        setItems(next);
      }
      setError('');
    } catch (err) {
      // A failed background fetch keeps what is shown (a dropped connection must not
      // put an error banner on a page that is working).
      if (mine === seq.current && !background) setError(err.message);
    } finally {
      if (mine === seq.current) {
        loadedOnce.current = true;
        setLoading(false);
      }
    }
  }, [path]);

  useEffect(() => {
    loadedOnce.current = false;
    refresh();
  }, [refresh]);

  useLiveRefresh(refresh);

  return { items, loading, error, refresh };
}
