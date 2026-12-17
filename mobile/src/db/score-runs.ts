import type { SQLiteDatabase } from 'expo-sqlite';

import { SCORE_VERSION, type Score } from '@/money-facts/score';
import type { Day } from '@/utils/dates';

/**
 * Keeps the score each time it changes, with the points behind it. Returns how far the number has
 * moved since the last one kept before this month, or null when there is nothing fair to compare.
 */
export async function keepScore(
  db: SQLiteDatabase,
  score: Score,
  today: Day
): Promise<number | null> {
  const parts = JSON.stringify(score.lines);
  const last = await db.getFirstAsync<{ parts: string; version: number }>(
    'SELECT parts, version FROM score_runs ORDER BY id DESC LIMIT 1'
  );
  if (last?.parts !== parts || last.version !== SCORE_VERSION) {
    await db.runAsync(
      'INSERT INTO score_runs (day, total, checked, parts, version) VALUES (?, ?, ?, ?, ?)',
      today,
      score.total,
      score.checked,
      parts,
      SCORE_VERSION
    );
  }
  if (score.total === null) return null;
  const earlier = await db.getFirstAsync<{ total: number | null }>(
    'SELECT total FROM score_runs WHERE day < ? AND version = ? ORDER BY id DESC LIMIT 1',
    `${today.slice(0, 7)}-01`,
    SCORE_VERSION
  );
  return earlier?.total == null ? null : score.total - earlier.total;
}
