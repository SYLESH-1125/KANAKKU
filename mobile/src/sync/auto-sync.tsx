import { usePathname } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useSession } from '@/account/session';

import { countWaiting, syncNow, useSyncStatus } from './sync';

/** Moving between screens quickly does not ask again and again. */
const QUIET_MS = 10_000;
/** How long a customer's answer can take to appear while the worker waits for it. */
const CHECK_MS = 30_000;

/**
 * Keeps the account's copy up to date without being asked: when the app opens or comes back, and
 * when the worker moves to another screen, which is also what happens after every save. While the
 * app is in front it also looks for customers' answers.
 */
export function AutoSync() {
  const db = useSQLiteContext();
  const pathname = usePathname();
  const signedIn = useSession(({ session }) => Boolean(session));

  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    countWaiting(db).then(
      (waiting) => {
        const { lastSyncedAt } = useSyncStatus.getState();
        const recent = lastSyncedAt && Date.now() - Date.parse(lastSyncedAt) < QUIET_MS;
        if (current && (waiting > 0 || !recent)) syncNow(db);
      },
      () => {}
    );
    return () => {
      current = false;
    };
  }, [db, signedIn, pathname]);

  useEffect(() => {
    if (!signedIn) return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncNow(db);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') syncNow(db);
    }, CHECK_MS);
    return () => {
      listener.remove();
      clearInterval(timer);
    };
  }, [db, signedIn]);

  return null;
}
