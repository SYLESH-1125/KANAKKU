import type { SQLiteDatabase } from 'expo-sqlite';

import { notPaid } from '@/testing/answers';
import { openTestDatabase } from '@/testing/node-database';

import { attachReceipt, findSamePayment, findSavedReceipt, type NewReceipt } from './receipts';
import {
  addAcknowledgement,
  addRecord,
  correctRecord,
  getRecord,
  monthSummary,
  setCancelled,
  type RecordDetails,
} from './records';
import { migrate, migrations } from './schema';

let db: SQLiteDatabase;

const details: RecordDetails = {
  amountPaise: 50000,
  occurredOn: '2026-12-13',
  description: 'Blouse stitching',
  paymentMethod: 'UPI',
  category: 'WORK_INCOME',
  customerName: 'Lakshmi',
  customerPhone: null,
};
const receipt: NewReceipt = {
  fingerprint: 'aa',
  fileName: 'aa.png',
  reading: {
    amountPaise: 50000,
    paidOn: '2026-12-13',
    reference: '634712345678',
    outcome: 'SUCCESS',
  },
};
const without = (change: Partial<NewReceipt['reading']>): NewReceipt => ({
  ...receipt,
  reading: { ...receipt.reading, ...change },
});

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});

const add = (id: string, change: Partial<RecordDetails> = {}, proof?: NewReceipt) =>
  addRecord(db, { id, direction: 'IN', details: { ...details, ...change }, receipt: proof });
const status = async (id: string) => (await getRecord(db, id))?.evidenceStatus;

test('a successful payment with a bank reference is a digital record and counts as income', async () => {
  await add('a', {}, receipt);
  expect(await getRecord(db, 'a')).toMatchObject({
    source: 'RECEIPT',
    evidenceStatus: 'DIGITALLY_RECORDED',
    receiptFile: 'aa.png',
    receiptReference: '634712345678',
  });
  expect(await monthSummary(db, '2026-12')).toMatchObject({ workIncome: 50000, digital: 50000 });
});

test('a receipt for a loan is proven money but not income', async () => {
  await add('a', { category: 'LOAN_RECEIVED' }, receipt);
  expect(await status('a')).toBe('DIGITALLY_RECORDED');
  expect(await monthSummary(db, '2026-12')).toMatchObject({ workIncome: 0, digital: 0 });
});

test.each([
  ['no bank reference', without({ reference: null })],
  ['an unclear result', without({ outcome: 'UNKNOWN' })],
  ['an unreadable amount', without({ amountPaise: null })],
  ['an unreadable date', without({ paidOn: null })],
])("a receipt with %s stays the worker's own word", async (_, proof) => {
  await add('a', {}, proof);
  expect(await status('a')).toBe('WORKER_DECLARED');
});

test.each([
  ['amount', { amountPaise: 90000 }],
  ['day', { occurredOn: '2026-12-12' }],
  ['way of paying', { paymentMethod: 'CASH' as const }],
])('changing the %s away from the receipt loses its support', async (_, change) => {
  await add('a', {}, receipt);
  await correctRecord(db, 'a', { ...details, ...change }, null);
  expect(await status('a')).toBe('WORKER_DECLARED');
  await correctRecord(db, 'a', details, null);
  expect(await status('a')).toBe('DIGITALLY_RECORDED');
});

test.each(['FAILED', 'PENDING'] as const)('a %s payment is refused', async (outcome) => {
  await expect(add('a', {}, without({ outcome }))).rejects.toThrow();
  expect(await getRecord(db, 'a')).toBeNull();
});

test('a customer who disagrees outweighs the receipt', async () => {
  await add('a', {}, receipt);
  await addAcknowledgement(db, {
    transactionId: 'a',
    version: 1,
    answers: notPaid,
    language: 'en',
    signature: null,
  });
  expect(await status('a')).toBe('DISPUTED');
});

test('the same file, or another picture of the same payment, is found and cannot be saved twice', async () => {
  await add('a', {}, receipt);
  const cropped = { ...receipt, fingerprint: 'bb', fileName: 'bb.png' };

  expect(await findSavedReceipt(db, { fingerprint: 'aa', reference: null })).toBe('a');
  expect(await findSavedReceipt(db, { fingerprint: 'bb', reference: '634712345678' })).toBe('a');
  expect(await findSavedReceipt(db, { fingerprint: 'bb', reference: null })).toBeNull();
  await expect(add('b', {}, receipt)).rejects.toThrow();
  await expect(add('b', {}, cropped)).rejects.toThrow();
  expect(await getRecord(db, 'b')).toBeNull();
});

test('pressing Save twice saves one record', async () => {
  await add('a', {}, receipt);
  await add('a', {}, receipt);
  expect((await monthSummary(db, '2026-12')).workIncome).toBe(50000);
});

test('a payment already written by hand is found, and the receipt joins it instead of doubling it', async () => {
  await add('a', { paymentMethod: 'CASH' });
  await add('other-day', { occurredOn: '2026-12-10' });
  await add('cancelled');
  await setCancelled(db, 'cancelled', true);

  expect((await findSamePayment(db, receipt.reading)).map((r) => r.id)).toEqual(['a']);
  await attachReceipt(db, 'a', receipt, 'UPI');

  expect(await getRecord(db, 'a')).toMatchObject({
    source: 'MANUAL',
    paymentMethod: 'UPI',
    evidenceStatus: 'DIGITALLY_RECORDED',
  });
  expect((await monthSummary(db, '2026-12')).workIncome).toBe(50000 * 2);
  expect(await findSamePayment(db, receipt.reading)).toEqual([]);
});

test('saved receipts cannot be changed or deleted', async () => {
  await add('a', {}, receipt);
  await expect(db.runAsync('UPDATE receipts SET read_amount_paise = 1')).rejects.toThrow();
  await expect(db.runAsync('DELETE FROM receipts')).rejects.toThrow();
});

test("records from the first version of the app survive the upgrade, with the customer's answers", async () => {
  const old = openTestDatabase();
  await old.execAsync('PRAGMA foreign_keys = ON;');
  await old.execAsync(migrations[0]);
  await old.execAsync(`PRAGMA user_version = 1;
    INSERT INTO transactions VALUES ('a', 'KNK-1', 'IN', 'INR', 'MANUAL', '2026-12-13T10:00:00Z');
    INSERT INTO transaction_versions VALUES
      ('a', 1, 50000, '2026-12-13', 'Blouse', 'CASH', 'WORK_INCOME', NULL, NULL, 0, NULL, 'now');
    INSERT INTO acknowledgements VALUES (1, 'a', 1, 'WORKER_PHONE_TAP', 'AGREED', 'en', NULL, 'now');`);

  await migrate(old);

  expect(await getRecord(old, 'a')).toMatchObject({
    publicId: 'KNK-1',
    amountPaise: 50000,
    evidenceStatus: 'CUSTOMER_CORROBORATED',
    receiptFile: null,
  });
  await expect(old.runAsync('DELETE FROM transactions')).rejects.toThrow();
  expect(await old.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
  await expect(
    old.runAsync(`INSERT INTO acknowledgements VALUES (2, 'zz', 1, 'WORKER_PHONE_TAP', 'AGREED', 'en', NULL, 'now')`)
  ).rejects.toThrow();
  await addRecord(old, { id: 'b', direction: 'IN', details, receipt });
  expect((await getRecord(old, 'b'))?.evidenceStatus).toBe('DIGITALLY_RECORDED');
});
