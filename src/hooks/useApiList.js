import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// Backs a CRUD page with a live collection from the API.
// Expects the endpoint to return { items: [...] }.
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

  const refresh = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    try {
      const { items } = await api(path);
      setItems(items);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      loadedOnce.current = true;
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    loadedOnce.current = false;
    refresh();
  }, [refresh]);

  return { items, loading, error, refresh };
}
