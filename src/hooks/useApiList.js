import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

// Backs a CRUD page with a live collection from the API.
// Expects the endpoint to return { items: [...] }.
export function useApiList(path) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { items } = await api(path);
      setItems(items);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { items, loading, error, refresh };
}
