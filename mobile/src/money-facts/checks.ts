import type { MoneyRecord } from '@/db/records';

export type RecordChecks = {
  /** Groups of records with the same amount, day and direction: perhaps one payment saved twice. */
  repeats: MoneyRecord[][];
  disputed: MoneyRecord[];
  /** Work income that only the worker has confirmed, largest first. */
  unproven: MoneyRecord[];
};

/** Everything in the records that deserves a second look. */
export function checkRecords(records: MoneyRecord[]): RecordChecks {
  const counted = records.filter((record) => !record.cancelled);
  const groups = new Map<string, MoneyRecord[]>();
  for (const record of counted) {
    const key = [record.direction, record.occurredOn, record.amountPaise].join(' ');
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return {
    // Two payments with different bank references are certainly not the same one.
    repeats: [...groups.values()].filter(
      (group) =>
        group.length > 1 && group.some(({ receiptReference }) => receiptReference === null)
    ),
    disputed: counted.filter((record) => record.evidenceStatus === 'DISPUTED'),
    unproven: counted
      .filter(
        (record) =>
          record.category === 'WORK_INCOME' && record.evidenceStatus === 'WORKER_DECLARED'
      )
      .sort((a, b) => b.amountPaise - a.amountPaise),
  };
}
