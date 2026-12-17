import type { SQLiteDatabase } from 'expo-sqlite';

import { listDues } from '@/db/dues';
import { listRecords } from '@/db/records';
import { migrate } from '@/db/schema';
import { checkRecords } from '@/money-facts/checks';
import { forecast } from '@/money-facts/forecast';
import { finishedMonths } from '@/money-facts/months';
import { findTrustWarnings } from '@/money-facts/trust';
import { forgetFamily, useFamily } from '@/profile/family';
import { openTestDatabase } from '@/testing/node-database';

import { hasDemoData, loadDemoData } from './demo-data';

jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
  getRandomBytes: (n: number) => jest.requireActual('node:crypto').randomBytes(n),
}));

const TODAY = '2026-12-15';
let db: SQLiteDatabase;

beforeEach(async () => {
  forgetFamily();
  db = openTestDatabase();
  await migrate(db);
});

test('the demo gives every screen something to show', async () => {
  const added = await loadDemoData(db, TODAY);
  const records = await listRecords(db);
  expect(records).toHaveLength(added);

  // Four finished months, each in the range asked for: ₹15,000 to ₹25,000 of work.
  const months = finishedMonths(records, TODAY);
  expect(months.length).toBeGreaterThanOrEqual(3);
  for (const { income, expenses } of months) {
    expect(income).toBeGreaterThanOrEqual(15_000_00);
    expect(income).toBeLessThanOrEqual(25_000_00);
    expect(expenses).toBeGreaterThan(0);
  }
  expect(forecast(months, TODAY)).not.toBeNull();

  const checks = checkRecords(records);
  expect(checks.repeats).toHaveLength(1);
  expect(checks.disputed.map(({ customerName }) => customerName)).toEqual(['Revathi']);
  expect(checks.unproven.length).toBeGreaterThan(0);
  expect(records.some(({ evidenceStatus }) => evidenceStatus === 'CUSTOMER_CORROBORATED')).toBe(
    true
  );

  const family = useFamily.getState().members;
  expect(findTrustWarnings(records, family).family).toHaveLength(1);

  const dues = await listDues(db);
  expect(dues).toHaveLength(3);
  expect(dues.filter(({ dueOn }) => dueOn !== null && dueOn < TODAY)).toHaveLength(1);
});

test('demo records are never queued for the server, and the demo is added only once', async () => {
  await loadDemoData(db, TODAY);
  const waiting = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM outbox');
  expect(waiting?.n).toBe(0);
  expect(await hasDemoData(db)).toBe(true);
  expect(await loadDemoData(db, TODAY)).toBe(0);
  expect(useFamily.getState().members).toHaveLength(1);
});

test('the demo has a loan, so the loan part of Credit Ready can be judged', async () => {
  await loadDemoData(db, TODAY);
  const categories = (await listRecords(db)).map(({ category }) => category);
  expect(categories).toContain('LOAN_RECEIVED');
  expect(categories).toContain('LOAN_REPAYMENT');
});
