import type { SQLiteDatabase } from 'expo-sqlite';

import { insertReceipt, type NewReceipt, type SavedReading } from './insert-receipt';
import {
  getRecord,
  insertNextVersion,
  listRecords,
  type MoneyRecord,
  type PaymentMethod,
} from './records';
import { inTransaction } from './transaction';

export type { NewReceipt, SavedReading };

/** The record that already has this file, or another picture of the same payment. */
export async function findSavedReceipt(
  db: SQLiteDatabase,
  { fingerprint, reference }: { fingerprint: string; reference: string | null }
): Promise<string | null> {
  const row = await db.getFirstAsync<{ id: string }>(
    'SELECT transaction_id AS id FROM receipts WHERE fingerprint = ? OR read_reference = ?',
    fingerprint,
    reference
  );
  return row?.id ?? null;
}

/** Records typed in earlier that look like the payment on this receipt. The worker decides. */
export async function findSamePayment(
  db: SQLiteDatabase,
  { amountPaise, paidOn }: SavedReading
): Promise<MoneyRecord[]> {
  if (amountPaise === null || paidOn === null) return [];
  return (await listRecords(db)).filter(
    (record) =>
      record.amountPaise === amountPaise &&
      record.occurredOn === paidOn &&
      record.receiptFile === null &&
      !record.cancelled
  );
}

/** Adds a receipt to a record typed in earlier, so one payment is never counted twice. */
export async function attachReceipt(
  db: SQLiteDatabase,
  id: string,
  receipt: NewReceipt,
  /** How the receipt says it was paid. Used when the record says cash. */
  paymentMethod: PaymentMethod
): Promise<void> {
  await inTransaction(db, async () => {
    await insertReceipt(db, id, receipt);
    const record = await getRecord(db, id);
    if (record?.paymentMethod !== 'CASH') return;
    await insertNextVersion(db, id, (current) => ({
      details: { ...current, paymentMethod },
      cancelled: current.cancelled,
      reason: null,
    }));
  });
}
