import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useSyncStatus } from '@/sync/sync';

/**
 * Reads from the phone's database each time the screen comes into view, so it always shows
 * what was just saved. `load` must be stable: define it outside the component or memoise it.
 * The value is undefined until the first read finishes.
 */
export function useLoaded<T>(load: (db: SQLiteDatabase) => Promise<T>) {
  const db = useSQLiteContext();
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(async () => setValue(await load(db)), [db, load]);

  const start = useCallback(() => {
    let current = true;
    load(db).then(
      (loaded) => current && setValue(loaded),
      (problem) => current && setError(problem)
    );
    return () => {
      current = false;
    };
  }, [db, load]);

  const startedBy = useRef<typeof start>(null);
  useFocusEffect(
    useCallback(() => {
      startedBy.current = start;
      return start();
    }, [start])
  );
  // Expo Router does not report focus when the whole app is swapped in at the end of setup, so the
  // first read must not depend on it. This runs after the effect above and only if that did not.
  useEffect(() => {
    if (startedBy.current !== start) return start();
  }, [start]);

  // Records that arrive from the worker's account appear on the open screen by themselves.
  const revision = useSyncStatus((status) => status.revision);
  const seen = useRef(revision);
  useEffect(() => {
    if (seen.current === revision) return;
    seen.current = revision;
    return start();
  }, [revision, start]);

  // Handing the error to React shows the app's error screen instead of an empty one.
  if (error) throw error;
  return { value, reload };
}
