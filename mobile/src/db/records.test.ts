import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SQLiteDatabase } from 'expo-sqlite';

import { agreed, notPaid } from '@/testing/answers';
import { openTestDatabase } from '@/testing/node-database';

import {
  addAcknowledgement,
  addRecord,
  correctRecord,
  getHistory,
  getRecord,
  listRecords,
  monthSummary,
  recentDescriptions,
  setCancelled,
  type RecordDetails,
} from './records';
import { migrate } from './schema';

let db: SQLiteDatabase;

const blouse: RecordDetails = {
  amountPaise: 50000,
  occurredOn: '2026-12-13',
  description: 'Blouse stitching',
  paymentMethod: 'CASH',
  category: 'WORK_INCOME',
  customerName: 'Lakshmi',
  customerPhone: null,
};

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});

const add = (id: string, details: Partial<RecordDetails> = {}, direction: 'IN' | 'OUT' = 'IN') =>
  addRecord(db, { id, direction, details: { ...blouse, ...details } });

const answer = async (id: string, version: number, outcome: 'AGREED' | 'DISAGREED') =>
  addAcknowledgement(db, {
    transactionId: id,
    version,
    answers: outcome === 'AGREED' ? agreed((await getRecord(db, id))!.amountPaise) : notPaid,
    language: 'en',
    signature: null,
  });

test("Meena's entry is saved as her own word, with a KNK number", async () => {
  await add('a');

  expect(await getRecord(db, 'a')).toMatchObject({
    ...blouse,
    version: 1,
    direction: 'IN',
    currency: 'INR',
    source: 'MANUAL',
    evidenceStatus: 'WORKER_DECLARED',
    cancelled: false,
    publicId: expect.stringMatching(/^KNK-[0-9A-Z]{4}-[0-9A-Z]{4}$/),
  });
});

test('saving the same entry twice keeps one record', async () => {
  await add('a');
  await add('a');
  expect(await listRecords(db)).toHaveLength(1);
});

test('a customer who agrees strengthens the record', async () => {
  await add('a');
  await answer('a', 1, 'AGREED');
  expect((await getRecord(db, 'a'))?.evidenceStatus).toBe('CUSTOMER_CORROBORATED');
});

test.each([
  ['amount', { amountPaise: 90000 }],
  ['date', { occurredOn: '2026-12-12' }],
  ['work', { description: 'Saree fall' }],
  ['customer', { customerName: 'Someone else' }],
])('changing the %s after the customer agreed removes their agreement', async (_, change) => {
  await add('a');
  await answer('a', 1, 'AGREED');

  await correctRecord(db, 'a', { ...blouse, ...change }, 'Wrong entry');

  expect(await getRecord(db, 'a')).toMatchObject({ version: 2, evidenceStatus: 'WORKER_DECLARED' });
});

test('changing only the category keeps the agreement, which was not about the category', async () => {
  await add('a');
  await answer('a', 1, 'AGREED');
  await correctRecord(db, 'a', { ...blouse, category: 'OTHER_INCOME' }, null);
  expect((await getRecord(db, 'a'))?.evidenceStatus).toBe('CUSTOMER_CORROBORATED');
});

test('a dispute stays until the customer agrees, even after a correction', async () => {
  await add('a');
  await answer('a', 1, 'DISAGREED');
  await correctRecord(db, 'a', { ...blouse, amountPaise: 40000 }, null);
  expect((await getRecord(db, 'a'))?.evidenceStatus).toBe('DISPUTED');

  await answer('a', 2, 'AGREED');
  expect((await getRecord(db, 'a'))?.evidenceStatus).toBe('CUSTOMER_CORROBORATED');
});

test('a customer cannot answer about details that have since changed', async () => {
  await add('a');
  await correctRecord(db, 'a', { ...blouse, amountPaise: 40000 }, null);
  await expect(answer('a', 1, 'AGREED')).rejects.toThrow();
});

test('corrections keep every earlier version', async () => {
  await add('a');
  await correctRecord(db, 'a', { ...blouse, amountPaise: 45000 }, 'Typed wrongly');

  const { versions } = await getHistory(db, 'a');
  expect(versions.map((v) => [v.version, v.amountPaise, v.reason])).toEqual([
    [2, 45000, 'Typed wrongly'],
    [1, 50000, null],
  ]);
});

test.each([
  'UPDATE transaction_versions SET amount_paise = 1',
  'DELETE FROM transaction_versions',
  'UPDATE transactions SET direction = "OUT"',
  'DELETE FROM transactions',
  "UPDATE acknowledgements SET outcome = 'AGREED'",
  'DELETE FROM acknowledgements',
])('the database itself refuses: %s', async (sql) => {
  await add('a');
  await answer('a', 1, 'DISAGREED');
  await expect(db.execAsync(sql.replaceAll('"', "'"))).rejects.toThrow(/cannot be changed/);
});

test('a cancelled record stays visible but is not counted, and can be brought back', async () => {
  await add('a');
  await setCancelled(db, 'a', true);
  expect(await listRecords(db)).toHaveLength(1);
  expect((await monthSummary(db, '2026-12')).workIncome).toBe(0);

  await setCancelled(db, 'a', false);
  expect((await monthSummary(db, '2026-12')).workIncome).toBe(50000);
});

test('the month keeps declared, agreed and disputed money apart and leaves loans out', async () => {
  await add('declared', { amountPaise: 10000 });
  await add('agreed', { amountPaise: 20000 });
  await answer('agreed', 1, 'AGREED');
  await add('disputed', { amountPaise: 40000 });
  await answer('disputed', 1, 'DISAGREED');
  await add('loan', { amountPaise: 80000, category: 'LOAN_RECEIVED' });
  await add('thread', { amountPaise: 5000, category: 'BUSINESS_EXPENSE' }, 'OUT');
  await add('rent', { amountPaise: 7000, category: 'HOUSEHOLD_EXPENSE' }, 'OUT');
  await add('last month', { amountPaise: 99900, occurredOn: '2026-11-30' });

  expect(await monthSummary(db, '2026-12')).toEqual({
    workIncome: 30000,
    digital: 0,
    declared: 10000,
    corroborated: 20000,
    disputed: 40000,
    expenses: 12000,
  });
});

test('newest work day comes first', async () => {
  await add('old', { occurredOn: '2026-12-01' });
  await add('new', { occurredOn: '2026-12-12' });
  await add('middle', { occurredOn: '2026-12-05' });
  expect((await listRecords(db)).map((r) => r.id)).toEqual(['new', 'middle', 'old']);
});

test('suggests recent work without repeats', async () => {
  await add('a');
  await add('b');
  await new Promise((later) => setTimeout(later, 5));
  await add('c', { description: "Saree fall'; DROP TABLE transactions;--" });
  expect(await recentDescriptions(db, 'IN')).toEqual([
    "Saree fall'; DROP TABLE transactions;--",
    'Blouse stitching',
  ]);
});

test('refuses impossible amounts', async () => {
  await expect(add('a', { amountPaise: 0 })).rejects.toThrow();
  await expect(add('b', { amountPaise: 10.5 })).rejects.toThrow();
  expect(await listRecords(db)).toEqual([]);
});

test('records survive closing and reopening the app', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'kanakku-'));
  const path = join(folder, 'test.db');
  const first = openTestDatabase(path);
  await migrate(first);
  await addRecord(first, { id: 'a', direction: 'IN', details: blouse });
  await first.closeAsync();

  const second = openTestDatabase(path);
  await migrate(second);
  expect(await listRecords(second)).toHaveLength(1);
  await second.closeAsync();
  rmSync(folder, { recursive: true });
});

test('refuses to open records saved by a newer app', async () => {
  await db.execAsync('PRAGMA user_version = 999');
  await expect(migrate(db)).rejects.toThrow(/newer/);
});
