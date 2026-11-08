import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

// Payment mode, every student's computed account and each group's lesson
// days for a month, in one request. Only fetched for roles that can use
// them, so a teacher's dashboard never asks.
export function usePaymentInfo(enabled, month) {
  const [data, setData] = useState({ settings: null, accounts: {}, calendars: {}, today: '', month: '' });

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      setData(await api(`/payments/overview${month ? `?month=${month}` : ''}`));
    } catch {
      // The original columns keep working if this can't load.
    }
  }, [enabled, month]);

  useEffect(() => { refresh(); }, [refresh]);
  return { ...data, refresh };
}
