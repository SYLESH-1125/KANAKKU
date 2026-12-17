import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';

/** Real SQLite from Node behind the expo-sqlite calls this app uses, so tests run the true SQL. */
export function openTestDatabase(path = ':memory:') {
  const sqlite = new DatabaseSync(path);
  const bind = (params: unknown[]) => params.flat() as SQLInputValue[];
  const db = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    runAsync: async (sql: string, ...params: unknown[]) => sqlite.prepare(sql).run(...bind(params)),
    getFirstAsync: async (sql: string, ...params: unknown[]) =>
      sqlite.prepare(sql).get(...bind(params)) ?? null,
    getAllAsync: async (sql: string, ...params: unknown[]) => sqlite.prepare(sql).all(...bind(params)),
    withTransactionAsync: async (task: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await task();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    closeAsync: async () => sqlite.close(),
  };
  return db as unknown as SQLiteDatabase;
}
