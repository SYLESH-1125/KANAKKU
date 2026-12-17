import type { SQLiteDatabase } from 'expo-sqlite';

import { scoreRecords } from '@/money-facts/score';
import { removeEverything } from '@/sync/bundles';
import { openTestDatabase } from '@/testing/node-database';

import { addDue, closeDue, listDues, receiveDue } from './dues';
import { listRecords, setCancelled } from './records';
import { migrate } from './schema';
import { keepScore } from './score-runs';

let db: SQLiteDatabase;

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});

const owes = (id: string, dueOn: string | null = null) =>
  addDue(db, {
    id,
    customerName: 'Priya',
    customerPhone: '9876543210',
    description: 'Two blouses',
    amountPaise: 100_000,
    dueOn,
  });
const pay = async (id: string, amountPaise: number) =>
  receiveDue(db, (await listDues(db))[0], {
    id,
    amountPaise,
    paymentMethod: 'CASH',
    paidOn: '2026-12-14',
  });

test('money owed is not a record until it is paid, and then it is work income', async () => {
  await owes('a');
  expect(await listRecords(db)).toEqual([]);
  await pay('p1', 40_000);
  expect((await listDues(db))[0]).toMatchObject({ paidPaise: 40_000, leftPaise: 60_000 });
  expect((await listRecords(db))[0]).toMatchObject({
    amountPaise: 40_000,
    category: 'WORK_INCOME',
    customerName: 'Priya',
    partPayment: true,
  });
  await pay('p2', 60_000);
  expect(await listDues(db)).toEqual([]);
});

test('setting a payment aside puts the money back on the list', async () => {
  await owes('a');
  await pay('p1', 100_000);
  await setCancelled(db, 'p1', true);
  expect((await listDues(db))[0].leftPaise).toBe(100_000);
});

test('more than is owed is refused, and nothing is saved', async () => {
  await owes('a');
  await expect(pay('p1', 100_001)).rejects.toThrow();
  expect(await listRecords(db)).toEqual([]);
});

test('the earliest promise comes first, those without a day last, and closed ones go', async () => {
  await owes('none');
  await owes('late', '2027-01-01');
  await owes('early', '2026-12-01');
  expect((await listDues(db)).map(({ id }) => id)).toEqual(['early', 'late', 'none']);
  await closeDue(db, 'early');
  expect((await listDues(db)).map(({ id }) => id)).toEqual(['late', 'none']);
});

test('the score is kept only when it changes, and compared with last month', async () => {
  const score = (total: number) => ({
    ...scoreRecords([], 100, '2026-12-14'),
    total,
    lines: [{ part: 'profile' as const, points: total, of: 100 }],
  });
  const runs = async () => (await db.getAllAsync('SELECT * FROM score_runs')).length;
  expect(await keepScore(db, score(60), '2026-11-20')).toBeNull();
  expect(await keepScore(db, score(60), '2026-11-21')).toBeNull();
  expect(await runs()).toBe(1);
  expect(await keepScore(db, score(72), '2026-12-14')).toBe(12);
  expect(await runs()).toBe(2);
  await expect(db.execAsync('UPDATE score_runs SET total = 99')).rejects.toThrow();
});

test('logging out leaves nothing of it for the next person', async () => {
  await owes('a');
  await pay('p1', 40_000);
  await keepScore(db, scoreRecords([], 100, '2026-12-14'), '2026-12-14');
  await removeEverything(db);
  for (const table of ['dues', 'due_payments', 'score_runs', 'transactions']) {
    expect(await db.getAllAsync(`SELECT * FROM ${table}`)).toEqual([]);
  }
  // The protection is back for the next person's scores.
  await keepScore(db, scoreRecords([], 100, '2026-12-14'), '2026-12-14');
  await expect(db.execAsync('DELETE FROM score_runs')).rejects.toThrow();
});
