import type { SQLiteDatabase } from 'expo-sqlite';

import { monthBefore, type Day, type Month } from '@/utils/dates';

import { listRecords, type MoneyRecord } from './records';

export type HomeFacts = {
  /** Everything that came in this month, including loans and gifts. This is not income. */
  received: number;
  recordCount: number;
  firstDay: Day | null;
  totalRecords: number;
};

export async function homeFacts(db: SQLiteDatabase, month: Month): Promise<HomeFacts> {
  const facts = await db.getFirstAsync<HomeFacts>(
    `SELECT
       coalesce(sum(amount_paise) FILTER (WHERE direction = 'IN' AND substr(occurred_on, 1, 7) = ?), 0) AS received,
       count(*) FILTER (WHERE substr(occurred_on, 1, 7) = ?) AS recordCount,
       min(occurred_on) AS firstDay,
       count(*) AS totalRecords
     FROM records WHERE cancelled = 0`,
    month,
    month
  );
  return { received: 0, recordCount: 0, firstDay: null, totalRecords: 0, ...facts };
}

export type MonthIncome = {
  month: Month;
  digital: number;
  corroborated: number;
  declared: number;
  total: number;
  /** Days with at least one paid job. */
  workingDays: number;
};

/** Earned income for the last `count` months, oldest first. Disputed money is left out. */
export async function incomeByMonth(
  db: SQLiteDatabase,
  lastMonth: Month,
  count: number
): Promise<MonthIncome[]> {
  const rows = await db.getAllAsync<MonthIncome>(
    `SELECT substr(occurred_on, 1, 7) AS month,
       coalesce(sum(amount_paise) FILTER (WHERE evidence_status = 'DIGITALLY_RECORDED'), 0) AS digital,
       coalesce(sum(amount_paise) FILTER (WHERE evidence_status = 'CUSTOMER_CORROBORATED'), 0) AS corroborated,
       coalesce(sum(amount_paise) FILTER (WHERE evidence_status = 'WORKER_DECLARED'), 0) AS declared,
       sum(amount_paise) AS total,
       count(DISTINCT occurred_on) AS workingDays
     FROM records
     WHERE cancelled = 0 AND category = 'WORK_INCOME' AND evidence_status <> 'DISPUTED'
     GROUP BY 1`
  );
  const found = new Map(rows.map((row) => [row.month, row]));
  return Array.from({ length: count }, (_, n) => monthBefore(lastMonth, count - 1 - n)).map(
    (month) => ({
      ...(found.get(month) ?? {
        month,
        digital: 0,
        corroborated: 0,
        declared: 0,
        total: 0,
        workingDays: 0,
      }),
    })
  );
}

/** The one record most worth the worker's time: a disputed one, or the largest unproven income. */
export async function findWeakest(db: SQLiteDatabase): Promise<MoneyRecord | null> {
  const work = (await listRecords(db)).filter(
    (record) => record.category === 'WORK_INCOME' && !record.cancelled
  );
  const disputed = work.find((record) => record.evidenceStatus === 'DISPUTED');
  if (disputed) return disputed;
  const unproven = work.filter((record) => record.evidenceStatus === 'WORKER_DECLARED');
  return unproven.sort((a, b) => b.amountPaise - a.amountPaise)[0] ?? null;
}
