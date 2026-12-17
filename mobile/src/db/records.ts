import { getRandomBytes } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { EvidenceStatus } from '@/components/stitch';
import type { Language } from '@/i18n/messages';
import type { Day } from '@/utils/dates';

import { insertReceipt, type NewReceipt } from './insert-receipt';
import { inTransaction } from './transaction';

export type Direction = 'IN' | 'OUT';
export type PaymentMethod = 'CASH' | 'UPI' | 'BANK' | 'OTHER';
export type Category =
  | 'WORK_INCOME'
  | 'OTHER_INCOME'
  | 'LOAN_RECEIVED'
  | 'LOAN_REPAYMENT'
  | 'PERSONAL_TRANSFER'
  | 'REIMBURSEMENT'
  | 'BUSINESS_EXPENSE'
  | 'HOUSEHOLD_EXPENSE';
export type Outcome = 'AGREED' | 'DISAGREED';

/** The parts of a record the worker can fill in and later correct. */
export type RecordDetails = {
  amountPaise: number;
  occurredOn: Day;
  description: string;
  paymentMethod: PaymentMethod;
  category: Category;
  customerName: string | null;
  customerPhone: string | null;
  // Asked only in the guided steps.
  workType?: string | null;
  orderedOn?: Day | null;
  completedOn?: Day | null;
  repeatCustomer?: boolean | null;
  partPayment?: boolean;
  notes?: string | null;
};

/** What the customer said, one question at a time. */
export type CustomerAnswers = {
  workDone: boolean;
  amountRight: boolean;
  paid: boolean;
  /** What they say they paid. Zero when they say they did not pay. */
  paidPaise: number;
};

export type NewBill = { fingerprint: string; fileName: string };

export type MoneyRecord = RecordDetails & {
  id: string;
  publicId: string;
  direction: Direction;
  currency: 'INR';
  source: 'MANUAL' | 'RECEIPT' | 'WHATSAPP';
  recordedAt: string;
  version: number;
  cancelled: boolean;
  evidenceStatus: EvidenceStatus;
  /** The payment receipt kept with this record, and the bank's number read from it. */
  receiptFile: string | null;
  receiptReference: string | null;
  /** A photo of a bill, kept with an expense. */
  billFile: string | null;
  /** How the newest answer came: on this phone, or from the customer's own phone. */
  confirmMethod: Acknowledgement['method'] | null;
  /** Codes for the number and the device that answered a customer link. */
  confirmer: string | null;
  confirmDevice: string | null;
};

export type Version = RecordDetails & {
  version: number;
  cancelled: boolean;
  reason: string | null;
  createdAt: string;
};

export type Acknowledgement = {
  version: number;
  method: 'WORKER_PHONE_TAP' | 'WORKER_PHONE_SIGNATURE' | 'CUSTOMER_LINK';
  outcome: Outcome;
  signature: string | null;
  answeredAt: string;
  /** Null in answers given before the four questions existed. */
  workDone: boolean | null;
  amountRight: boolean | null;
  paid: boolean | null;
  paidPaise: number | null;
  /** The amount on the screen when they answered. */
  shownPaise: number;
  /** False once a fact they saw has been changed. */
  stillCovers: boolean;
};

const DETAILS = `amount_paise AS amountPaise, occurred_on AS occurredOn, description,
  payment_method AS paymentMethod, category, customer_name AS customerName,
  customer_phone AS customerPhone, version, cancelled, work_type AS workType,
  ordered_on AS orderedOn, completed_on AS completedOn, repeat_customer AS repeatCustomer,
  part_payment AS partPayment, notes`;

const RECORD = `${DETAILS}, id, public_id AS publicId, direction, currency, source,
  recorded_at AS recordedAt, evidence_status AS evidenceStatus,
  receipt_file AS receiptFile, receipt_reference AS receiptReference,
  bill_file AS billFile, confirm_method AS confirmMethod, confirmer,
  confirm_device AS confirmDevice`;

const INSERT_VERSION = `INSERT INTO transaction_versions
  (transaction_id, version, amount_paise, occurred_on, description, payment_method, category,
   customer_name, customer_phone, cancelled, reason, created_at, work_type, ordered_on, completed_on,
   repeat_customer, part_payment, notes)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

// SQLite has no true or false, only 1 and 0.
const flags = [
  'cancelled',
  'repeatCustomer',
  'partPayment',
  'workDone',
  'amountRight',
  'paid',
  'stillCovers',
] as const;

type Stored<T> = { [K in keyof T]: K extends (typeof flags)[number] ? number | null : T[K] };

function read<T extends object>(row: Stored<T>): T {
  const result: Record<string, unknown> = { ...row };
  for (const flag of flags) {
    if (typeof result[flag] === 'number') result[flag] = result[flag] === 1;
  }
  return result as T;
}

/** The caller makes the id when the form opens, so pressing Save twice still saves once. */
export async function addRecord(
  db: SQLiteDatabase,
  {
    id,
    direction,
    details,
    receipt,
    bill,
  }: {
    id: string;
    direction: Direction;
    details: RecordDetails;
    receipt?: NewReceipt;
    bill?: NewBill | null;
  }
): Promise<void> {
  const now = new Date().toISOString();
  await inTransaction(db, async () => {
    const { changes } = await db.runAsync(
      `INSERT INTO transactions (id, public_id, direction, source, recorded_at)
       VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      id,
      newPublicId(),
      direction,
      receipt ? 'RECEIPT' : 'MANUAL',
      now
    );
    if (changes === 0) return;
    await db.runAsync(INSERT_VERSION, versionValues(id, 1, details, false, null, now));
    if (receipt) await insertReceipt(db, id, receipt);
    if (bill) {
      await db.runAsync(
        'INSERT INTO bills (transaction_id, fingerprint, file_name, added_at) VALUES (?, ?, ?, ?)',
        id,
        bill.fingerprint,
        bill.fileName,
        now
      );
    }
  });
}

export async function correctRecord(
  db: SQLiteDatabase,
  id: string,
  details: RecordDetails,
  reason: string | null
): Promise<void> {
  await addVersion(db, id, (current) => ({ details, cancelled: current.cancelled, reason }));
}

/** A mistaken record is set aside, never deleted, and can be counted again. */
export async function setCancelled(db: SQLiteDatabase, id: string, cancelled: boolean) {
  await addVersion(db, id, (current) => ({ details: current, cancelled, reason: null }));
}

type Change = (current: MoneyRecord) => {
  details: RecordDetails;
  cancelled: boolean;
  reason: string | null;
};

async function addVersion(db: SQLiteDatabase, id: string, change: Change) {
  await inTransaction(db, () => insertNextVersion(db, id, change));
}

/** For use inside a transaction. */
export async function insertNextVersion(db: SQLiteDatabase, id: string, change: Change) {
  const current = await getRecord(db, id);
  if (!current) throw new Error('Record not found');
  const { details, cancelled, reason } = change(current);
  const now = new Date().toISOString();
  await db.runAsync(
    INSERT_VERSION,
    versionValues(id, current.version + 1, details, cancelled, reason, now)
  );
}

export async function addAcknowledgement(
  db: SQLiteDatabase,
  answer: {
    transactionId: string;
    /** The version that was on the screen when the customer answered. */
    version: number;
    answers: CustomerAnswers;
    language: Language;
    signature: string | null;
  }
): Promise<Outcome> {
  let outcome: Outcome = 'DISAGREED';
  await inTransaction(db, async () => {
    const current = await getRecord(db, answer.transactionId);
    if (current?.version !== answer.version) {
      throw new Error('These details changed after they were shown to the customer');
    }
    const { workDone, amountRight, paid, paidPaise } = answer.answers;
    if (workDone && amountRight && paid && paidPaise === current.amountPaise) outcome = 'AGREED';
    await db.runAsync(
      `INSERT INTO acknowledgements
       (transaction_id, version, method, outcome, language, signature, answered_at,
        work_done, amount_right, paid, paid_paise)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      answer.transactionId,
      answer.version,
      answer.signature ? 'WORKER_PHONE_SIGNATURE' : 'WORKER_PHONE_TAP',
      outcome,
      answer.language,
      answer.signature,
      new Date().toISOString(),
      workDone ? 1 : 0,
      amountRight ? 1 : 0,
      paid ? 1 : 0,
      paidPaise
    );
  });
  return outcome;
}

/** A photo or PDF can support one record only, whether as a receipt or as a bill. */
export async function isFileUsed(db: SQLiteDatabase, fingerprint: string): Promise<boolean> {
  const row = await db.getFirstAsync(
    `SELECT 1 FROM receipts WHERE fingerprint = ?
     UNION ALL SELECT 1 FROM bills WHERE fingerprint = ?`,
    fingerprint,
    fingerprint
  );
  return row !== null;
}

export async function getRecord(db: SQLiteDatabase, id: string): Promise<MoneyRecord | null> {
  const row = await db.getFirstAsync<Stored<MoneyRecord>>(
    `SELECT ${RECORD} FROM records WHERE id = ?`,
    id
  );
  return row && read<MoneyRecord>(row);
}

export async function listRecords(db: SQLiteDatabase, limit = -1): Promise<MoneyRecord[]> {
  const rows = await db.getAllAsync<Stored<MoneyRecord>>(
    `SELECT ${RECORD} FROM records ORDER BY occurred_on DESC, recorded_at DESC LIMIT ?`,
    limit
  );
  return rows.map((row) => read<MoneyRecord>(row));
}

export async function getHistory(db: SQLiteDatabase, id: string) {
  const versions = await db.getAllAsync<Stored<Version>>(
    `SELECT ${DETAILS}, reason, created_at AS createdAt
     FROM transaction_versions WHERE transaction_id = ? ORDER BY version DESC`,
    id
  );
  // The same facts as in the records view: a yes holds only while these are unchanged.
  const acknowledgements = await db.getAllAsync<Stored<Acknowledgement>>(
    `SELECT a.version, a.method, a.outcome, a.signature, a.answered_at AS answeredAt,
       a.work_done AS workDone, a.amount_right AS amountRight, a.paid, a.paid_paise AS paidPaise,
       seen.amount_paise AS shownPaise,
       (seen.amount_paise = now.amount_paise AND seen.occurred_on = now.occurred_on
         AND seen.description = now.description AND seen.payment_method = now.payment_method
         AND seen.customer_name IS now.customer_name) AS stillCovers
     FROM acknowledgements a
     JOIN transaction_versions seen
       ON seen.transaction_id = a.transaction_id AND seen.version = a.version
     JOIN records now ON now.id = a.transaction_id
     WHERE a.transaction_id = ? ORDER BY a.id DESC`,
    id
  );
  return {
    versions: versions.map((row) => read<Version>(row)),
    acknowledgements: acknowledgements.map((row) => read<Acknowledgement>(row)),
  };
}

export type MonthSummary = {
  workIncome: number;
  digital: number;
  declared: number;
  corroborated: number;
  disputed: number;
  expenses: number;
};

/** Only money earned from work is income. Loans, gifts and disputed records are left out. */
export async function monthSummary(db: SQLiteDatabase, month: string): Promise<MonthSummary> {
  const row = await db.getFirstAsync<Omit<MonthSummary, 'workIncome'>>(
    `SELECT
       coalesce(sum(amount_paise) FILTER (WHERE category = 'WORK_INCOME' AND evidence_status = 'DIGITALLY_RECORDED'), 0) AS digital,
       coalesce(sum(amount_paise) FILTER (WHERE category = 'WORK_INCOME' AND evidence_status = 'WORKER_DECLARED'), 0) AS declared,
       coalesce(sum(amount_paise) FILTER (WHERE category = 'WORK_INCOME' AND evidence_status = 'CUSTOMER_CORROBORATED'), 0) AS corroborated,
       coalesce(sum(amount_paise) FILTER (WHERE category = 'WORK_INCOME' AND evidence_status = 'DISPUTED'), 0) AS disputed,
       coalesce(sum(amount_paise) FILTER (WHERE category IN ('BUSINESS_EXPENSE', 'HOUSEHOLD_EXPENSE')), 0) AS expenses
     FROM records WHERE cancelled = 0 AND substr(occurred_on, 1, 7) = ?`,
    month
  );
  const parts = { digital: 0, declared: 0, corroborated: 0, disputed: 0, expenses: 0, ...row };
  return { workIncome: parts.digital + parts.declared + parts.corroborated, ...parts };
}

export async function recentDescriptions(db: SQLiteDatabase, direction: Direction) {
  const rows = await db.getAllAsync<{ description: string }>(
    `SELECT description FROM records WHERE direction = ? AND cancelled = 0
     GROUP BY description ORDER BY max(recorded_at) DESC LIMIT 4`,
    direction
  );
  return rows.map((row) => row.description);
}

function versionValues(
  id: string,
  version: number,
  d: RecordDetails,
  cancelled: boolean,
  reason: string | null,
  now: string
) {
  return [
    id,
    version,
    d.amountPaise,
    d.occurredOn,
    d.description,
    d.paymentMethod,
    d.category,
    d.customerName,
    d.customerPhone,
    cancelled ? 1 : 0,
    reason,
    now,
    d.workType ?? null,
    d.orderedOn ?? null,
    d.completedOn ?? null,
    d.repeatCustomer == null ? null : d.repeatCustomer ? 1 : 0,
    d.partPayment ? 1 : 0,
    d.notes ?? null,
  ];
}

// No I, L, O or U, so a number read aloud or written by hand is not confused.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function newPublicId(): string {
  const code = Array.from(getRandomBytes(8), (byte) => LETTERS[byte % LETTERS.length]).join('');
  return `KNK-${code.slice(0, 4)}-${code.slice(4)}`;
}
