import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

// Payment mode + computed balances for the students table. Only fetched
// for roles that can use them, so a teacher's dashboard never asks.
export function usePaymentInfo(enabled) {
  const [settings, setSettings] = useState(null);
  const [balances, setBalances] = useState({});

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const s = await api('/payments/settings');
      setSettings(s);
      const b = await api('/payments/balances');
      setBalances(Object.fromEntries(b.items.map((x) => [x.studentId, x])));
    } catch {
      // The legacy columns keep working if this can't load.
    }
  }, [enabled]);

  useEffect(() => { refresh(); }, [refresh]);
  return { settings, balances, refresh };
}
