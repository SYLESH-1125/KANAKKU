import type { SQLiteDatabase } from 'expo-sqlite';

import type { Day } from '@/utils/dates';

/** What was read from the receipt, kept exactly as read. */
export type SavedReading = {
  amountPaise: number | null;
  paidOn: Day | null;
  reference: string | null;
  outcome: 'SUCCESS' | 'FAILED' | 'PENDING' | 'UNKNOWN';
};

export type NewReceipt = {
  /** SHA-256 of the file, so the same file is recognised again. */
  fingerprint: string;
  fileName: string;
  reading: SavedReading;
};

/** For use inside a transaction. The database refuses failed payments and repeated receipts. */
export async function insertReceipt(db: SQLiteDatabase, transactionId: string, receipt: NewReceipt) {
  const { fingerprint, fileName, reading } = receipt;
  await db.runAsync(
    `INSERT INTO receipts (transaction_id, fingerprint, file_name, read_amount_paise, read_paid_on,
       read_reference, read_outcome, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    transactionId,
    fingerprint,
    fileName,
    reading.amountPaise,
    reading.paidOn,
    reading.reference,
    reading.outcome,
    new Date().toISOString()
  );
}
