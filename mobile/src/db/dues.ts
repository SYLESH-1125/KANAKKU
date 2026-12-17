import type { SQLiteDatabase } from 'expo-sqlite';

import type { Day } from '@/utils/dates';

import { addRecord, type PaymentMethod } from './records';

/** Money a customer still has to pay. It is not income until it is paid. */
export type Due = {
  id: string;
  customerName: string;
  customerPhone: string | null;
  description: string;
  amountPaise: number;
  /** What has been paid so far, from the records made for it that still count. */
  paidPaise: number;
  leftPaise: number;
  /** When they promised to pay. */
  dueOn: Day | null;
  createdAt: string;
};

export type NewDue = Pick<
  Due,
  'id' | 'customerName' | 'customerPhone' | 'description' | 'amountPaise' | 'dueOn'
>;

export async function addDue(db: SQLiteDatabase, due: NewDue): Promise<void> {
  await db.runAsync(
    `INSERT INTO dues (id, customer_name, customer_phone, description, amount_paise, due_on, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
    due.id,
    due.customerName,
    due.customerPhone,
    due.description,
    due.amountPaise,
    due.dueOn,
    new Date().toISOString()
  );
}

/** What is still owed, the earliest promise first. */
export async function listDues(db: SQLiteDatabase): Promise<Due[]> {
  const rows = await db.getAllAsync<Omit<Due, 'leftPaise'>>(
    `SELECT d.id, d.customer_name AS customerName, d.customer_phone AS customerPhone,
       d.description, d.amount_paise AS amountPaise, d.due_on AS dueOn, d.created_at AS createdAt,
       (SELECT coalesce(sum(r.amount_paise), 0) FROM due_payments p
        JOIN records r ON r.id = p.transaction_id
        WHERE p.due_id = d.id AND r.cancelled = 0) AS paidPaise
     FROM dues d WHERE d.closed_at IS NULL
     ORDER BY d.due_on IS NULL, d.due_on, d.created_at`
  );
  return rows
    .map((row) => ({ ...row, leftPaise: row.amountPaise - row.paidPaise }))
    .filter(({ leftPaise }) => leftPaise > 0);
}

/** Saves the payment as an ordinary income record and takes it off what is owed. */
export async function receiveDue(
  db: SQLiteDatabase,
  due: Due,
  payment: { id: string; amountPaise: number; paymentMethod: PaymentMethod; paidOn: Day }
): Promise<void> {
  if (payment.amountPaise > due.leftPaise) throw new Error('More than is owed');
  // First, because a link without its record changes nothing, while a record without its link would
  // leave the customer owing money they have paid.
  await db.runAsync(
    'INSERT INTO due_payments (transaction_id, due_id) VALUES (?, ?) ON CONFLICT DO NOTHING',
    payment.id,
    due.id
  );
  await addRecord(db, {
    id: payment.id,
    direction: 'IN',
    details: {
      amountPaise: payment.amountPaise,
      occurredOn: payment.paidOn,
      description: due.description,
      paymentMethod: payment.paymentMethod,
      category: 'WORK_INCOME',
      customerName: due.customerName,
      customerPhone: due.customerPhone,
      partPayment: payment.amountPaise < due.amountPaise,
    },
  });
}

/** For a mistake, or money that will not come. Payments already received stay as they are. */
export async function closeDue(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('UPDATE dues SET closed_at = ? WHERE id = ?', new Date().toISOString(), id);
}
