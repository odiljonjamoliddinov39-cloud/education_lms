import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useLiveRefresh } from '../lib/dataSync.js';

// Payment mode, every student's computed account and each group's lesson
// days for a month, in one request. Only fetched for roles that can use
// them, so a teacher's dashboard never asks.
export function usePaymentInfo(enabled, month) {
  const [data, setData] = useState({ settings: null, accounts: {}, calendars: {}, today: '', month: '' });

  const shown = useRef('');
  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const next = await api(`/payments/overview${month ? `?month=${month}` : ''}`);
      const json = JSON.stringify(next);
      if (json !== shown.current) { shown.current = json; setData(next); }
    } catch {
      // The original columns keep working if this can't load.
    }
  }, [enabled, month]);

  useEffect(() => { refresh(); }, [refresh]);
  useLiveRefresh(refresh);
  return { ...data, refresh };
}
