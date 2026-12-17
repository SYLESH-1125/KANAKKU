import type { SQLiteDatabase } from 'expo-sqlite';

import type { SavedReading } from './insert-receipt';
import {
  getHistory,
  getRecord,
  listRecords,
  type Acknowledgement,
  type MoneyRecord,
} from './records';

/**
 * YES: checked and it supports the record. NO: checked and something does not match.
 * OLD: it supported earlier details that have since changed. MISSING: there is nothing to check.
 */
export type Result = 'YES' | 'NO' | 'OLD' | 'MISSING';

export type PointKey =
  | 'workDone'
  | 'amountRight'
  | 'paid'
  | 'paidAmount'
  | 'receiptSuccess'
  | 'receiptReference'
  | 'receiptAmount'
  | 'receiptDate'
  | 'receiptMethod';

export type Check = {
  key: 'worker' | 'customer' | 'digital' | 'document' | 'field' | 'duplicate';
  result: Result;
  /** The single facts that were compared. */
  points: { key: PointKey; ok: boolean }[];
};

export type Evidence = {
  record: MoneyRecord;
  acknowledgements: Acknowledgement[];
  checks: Check[];
  /** Other records that could be the same payment written twice. */
  twins: MoneyRecord[];
};

/** Everything that was checked about a record. The status itself is decided in the records view. */
export async function getEvidence(db: SQLiteDatabase, id: string): Promise<Evidence | null> {
  const record = await getRecord(db, id);
  if (!record) return null;
  const { acknowledgements } = await getHistory(db, id);
  const reading = await db.getFirstAsync<SavedReading>(
    `SELECT read_amount_paise AS amountPaise, read_paid_on AS paidOn, read_reference AS reference,
       read_outcome AS outcome
     FROM receipts WHERE transaction_id = ?`,
    id
  );
  const twins = (await listRecords(db)).filter(
    (other) =>
      other.id !== id &&
      !other.cancelled &&
      other.direction === record.direction &&
      other.amountPaise === record.amountPaise &&
      other.occurredOn === record.occurredOn
  );
  const none: Check['points'] = [];

  return {
    record,
    acknowledgements,
    twins,
    checks: [
      { key: 'worker', result: 'YES', points: none },
      customerCheck(record, acknowledgements[0]),
      digitalCheck(record, reading),
      {
        key: 'document',
        result: record.receiptFile || record.billFile ? 'YES' : 'MISSING',
        points: none,
      },
      { key: 'field', result: 'MISSING', points: none },
      { key: 'duplicate', result: twins.length > 0 ? 'NO' : 'YES', points: none },
    ],
  };
}

function customerCheck(record: MoneyRecord, answer: Acknowledgement | undefined): Check {
  if (!answer) return { key: 'customer', result: 'MISSING', points: [] };
  const points: Check['points'] =
    answer.workDone === null
      ? [] // Answered in the first version of the app, which asked one question.
      : [
          { key: 'workDone', ok: answer.workDone },
          { key: 'amountRight', ok: answer.amountRight === true },
          { key: 'paid', ok: answer.paid === true },
          // The amount is compared with the details the customer was shown.
          { key: 'paidAmount', ok: answer.paidPaise === answer.shownPaise },
        ];
  if (answer.outcome === 'DISAGREED') return { key: 'customer', result: 'NO', points };
  return { key: 'customer', result: answer.stillCovers ? 'YES' : 'OLD', points };
}

function digitalCheck(record: MoneyRecord, reading: SavedReading | null): Check {
  if (!reading) return { key: 'digital', result: 'MISSING', points: [] };
  const points: Check['points'] = [
    { key: 'receiptSuccess', ok: reading.outcome === 'SUCCESS' },
    { key: 'receiptReference', ok: reading.reference !== null },
    { key: 'receiptAmount', ok: reading.amountPaise === record.amountPaise },
    { key: 'receiptDate', ok: reading.paidOn === record.occurredOn },
    {
      key: 'receiptMethod',
      ok: record.paymentMethod === 'UPI' || record.paymentMethod === 'BANK',
    },
  ];
  return { key: 'digital', result: points.every(({ ok }) => ok) ? 'YES' : 'NO', points };
}
