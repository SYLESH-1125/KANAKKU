import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getFinancialHistory, type FinancialRow } from '@/api/financial-history';
import { useSession } from '@/account/session';

/** Refetches on focus and discards responses from a previous worker session. */
export function useFinancialHistory() {
  const session = useSession((state) => state.session);
  const [rows, setRows] = useState<FinancialRow[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const token = session?.token;
  const workerId = session?.workerId;
  const reload = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const data = await getFinancialHistory(token);
      if (useSession.getState().session?.token === token && useSession.getState().session?.workerId === workerId) {
        setRows(data);
        setError(false);
      }
    } catch {
      if (useSession.getState().session?.token === token && useSession.getState().session?.workerId === workerId) setError(true);
    } finally {
      if (useSession.getState().session?.token === token && useSession.getState().session?.workerId === workerId) setBusy(false);
    }
  }, [token, workerId]);
  useFocusEffect(useCallback(() => {
    setRows(null);
    setError(false);
    void reload();
    return () => { setRows(null); };
  }, [reload]));
  return { rows, error, busy, reload };
}
