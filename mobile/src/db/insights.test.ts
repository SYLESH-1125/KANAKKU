import type { SQLiteDatabase } from 'expo-sqlite';

import { notPaid } from '@/testing/answers';
import { openTestDatabase } from '@/testing/node-database';

import { filterRecords, noFilter } from './filter-records';
import { findWeakest, homeFacts, incomeByMonth } from './insights';
import { addAcknowledgement, addRecord, listRecords, setCancelled, type RecordDetails } from './records';
import { migrate } from './schema';

let db: SQLiteDatabase;

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});

const add = (id: string, change: Partial<RecordDetails> = {}, direction: 'IN' | 'OUT' = 'IN') =>
  addRecord(db, {
    id,
    direction,
    details: {
      amountPaise: 10000,
      occurredOn: '2026-12-13',
      description: 'Blouse stitching',
      paymentMethod: 'CASH',
      category: direction === 'IN' ? 'WORK_INCOME' : 'BUSINESS_EXPENSE',
      customerName: 'Lakshmi',
      customerPhone: null,
      ...change,
    },
  });

test('money received and money earned are different totals', async () => {
  await add('work');
  await add('loan', { amountPaise: 90000, category: 'LOAN_RECEIVED' });
  await add('spent', { amountPaise: 4000 }, 'OUT');
  await add('older', { occurredOn: '2026-10-02' });
  await add('mistake', { occurredOn: '2026-01-01' });
  await setCancelled(db, 'mistake', true);

  expect(await homeFacts(db, '2026-12')).toEqual({
    received: 100000,
    recordCount: 3,
    firstDay: '2026-10-02',
    totalRecords: 4,
  });
});

test('months with no work are shown as empty, not skipped', async () => {
  await add('dec1');
  await add('dec1-again');
  await add('dec2', { occurredOn: '2026-12-14' });
  await add('oct', { occurredOn: '2026-10-02', amountPaise: 5000 });
  await add('loan', { category: 'LOAN_RECEIVED' });
  await add('disputed', { occurredOn: '2026-12-01' });
  await addAcknowledgement(db, {
    transactionId: 'disputed',
    version: 1,
    answers: notPaid,
    language: 'en',
    signature: null,
  });

  expect(await incomeByMonth(db, '2026-12', 3)).toEqual([
    { month: '2026-10', digital: 0, corroborated: 0, declared: 5000, total: 5000, workingDays: 1 },
    { month: '2026-11', digital: 0, corroborated: 0, declared: 0, total: 0, workingDays: 0 },
    { month: '2026-12', digital: 0, corroborated: 0, declared: 30000, total: 30000, workingDays: 2 },
  ]);
});

test('the next step points at a disputed record first, then the largest unproven one', async () => {
  expect(await findWeakest(db)).toBeNull();
  await add('small');
  await add('large', { amountPaise: 70000 });
  await add('loan', { amountPaise: 999900, category: 'LOAN_RECEIVED' });
  expect(await findWeakest(db)).toMatchObject({ id: 'large' });

  await addAcknowledgement(db, {
    transactionId: 'small',
    version: 1,
    answers: notPaid,
    language: 'en',
    signature: null,
  });
  expect(await findWeakest(db)).toMatchObject({ id: 'small', evidenceStatus: 'DISPUTED' });
});

test('activity can be searched and filtered', async () => {
  await add('a', { description: 'Saree fall', customerName: 'Priya' });
  await add('b', { paymentMethod: 'UPI', occurredOn: '2026-11-02' });
  await add('c', { description: 'Thread', customerName: null, amountPaise: 4550 }, 'OUT');
  const all = await listRecords(db);
  const ids = (change: object) =>
    filterRecords(all, { ...noFilter, ...change }, '2026-12-14')
      .map((r) => r.id)
      .sort();

  expect(ids({})).toEqual(['a', 'b', 'c']);
  expect(ids({ kind: 'IN' })).toEqual(['a', 'b']);
  expect(ids({ kind: 'OUT' })).toEqual(['c']);
  expect(ids({ kind: 'UPI' })).toEqual(['b']);
  expect(ids({ period: 'THIS_MONTH' })).toEqual(['a', 'c']);
  expect(ids({ period: 'LAST_MONTH' })).toEqual(['b']);
  expect(ids({ search: ' priya ' })).toEqual(['a']);
  expect(ids({ search: '45.50' })).toEqual(['c']);
  expect(ids({ search: '₹100' })).toEqual(['a', 'b']);
  expect(ids({ search: 'nothing like this' })).toEqual([]);
});
