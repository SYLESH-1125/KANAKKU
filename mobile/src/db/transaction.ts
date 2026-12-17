import type { SQLiteDatabase } from 'expo-sqlite';

let last: Promise<unknown> = Promise.resolve();

/**
 * Runs changes that must all happen or not at all. Everything in the app shares one connection,
 * which can hold one transaction at a time, so they wait for each other here. Without this, saving
 * a record while sync is storing others would fail.
 */
export function inTransaction<T>(db: SQLiteDatabase, task: () => Promise<T>): Promise<T> {
  const run = last.then(async () => {
    let result: T;
    await db.withTransactionAsync(async () => {
      result = await task();
    });
    return result!;
  });
  last = run.catch(() => {});
  return run;
}
