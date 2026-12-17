import type { SQLiteDatabase } from 'expo-sqlite';

import { agreed, notPaid } from '@/testing/answers';
import { openTestDatabase } from '@/testing/node-database';

import { getEvidence, type Check } from './evidence';
import type { NewReceipt } from './receipts';
import {
  addAcknowledgement,
  addRecord,
  correctRecord,
  getHistory,
  getRecord,
  setCancelled,
  type CustomerAnswers,
  type RecordDetails,
} from './records';
import { migrate, migrations } from './schema';

let db: SQLiteDatabase;

const details: RecordDetails = {
  amountPaise: 50000,
  occurredOn: '2026-12-13',
  description: 'Blouse stitching',
  paymentMethod: 'CASH',
  category: 'WORK_INCOME',
  customerName: 'Lakshmi',
  customerPhone: null,
  workType: 'TAILOR',
  orderedOn: '2026-12-10',
  completedOn: '2026-12-12',
  repeatCustomer: true,
  partPayment: false,
  notes: 'Blue silk',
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

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});

const add = (id: string, change: Partial<RecordDetails> = {}, more: object = {}) =>
  addRecord(db, { id, direction: 'IN', details: { ...details, ...change }, ...more });
const answer = (id: string, answers: CustomerAnswers, version = 1) =>
  addAcknowledgement(db, { transactionId: id, version, answers, language: 'en', signature: null });
const results = async (id: string) =>
  Object.fromEntries(
    (await getEvidence(db, id))!.checks.map(({ key, result }: Check) => [key, result])
  );

test('the guided details are kept, and survive a correction and a cancel', async () => {
  await add('a');
  expect(await getRecord(db, 'a')).toMatchObject(details);
  await correctRecord(db, 'a', { ...details, amountPaise: 60000 }, null);
  await setCancelled(db, 'a', true);
  expect(await getRecord(db, 'a')).toMatchObject({ ...details, amountPaise: 60000 });
});

test('a short entry leaves the guided details empty', async () => {
  const { workType, orderedOn, completedOn, repeatCustomer, partPayment, notes, ...short } =
    details;
  await addRecord(db, { id: 'a', direction: 'IN', details: short });
  expect(await getRecord(db, 'a')).toMatchObject({
    workType: null,
    orderedOn: null,
    completedOn: null,
    repeatCustomer: null,
    partPayment: false,
    notes: null,
  });
});

test('the customer agrees only when all four answers match the record', async () => {
  await add('a');
  await answer('a', agreed(50000));
  expect((await getRecord(db, 'a'))?.evidenceStatus).toBe('CUSTOMER_CORROBORATED');
  expect((await getHistory(db, 'a')).acknowledgements[0]).toMatchObject({
    outcome: 'AGREED',
    workDone: true,
    amountRight: true,
    paid: true,
    paidPaise: 50000,
  });
});

test.each<[string, CustomerAnswers]>([
  ['the work is not finished', { ...agreed(50000), workDone: false }],
  ['the amount is wrong', { ...agreed(50000), amountRight: false }],
  ['nothing was paid', notPaid],
  ['a smaller amount was paid', agreed(30000)],
])('the record is disputed when %s', async (_, answers) => {
  await add('a');
  await answer('a', answers);
  expect((await getRecord(db, 'a'))?.evidenceStatus).toBe('DISPUTED');
});

test('evidence for a record only the worker has confirmed says what is missing', async () => {
  await add('a');
  expect(await results('a')).toEqual({
    worker: 'YES',
    customer: 'MISSING',
    digital: 'MISSING',
    document: 'MISSING',
    field: 'MISSING',
    duplicate: 'YES',
  });
});

test('evidence names each customer answer that did not match', async () => {
  await add('a');
  await answer('a', agreed(30000));
  const customer = (await getEvidence(db, 'a'))!.checks.find(({ key }) => key === 'customer')!;
  expect(customer.result).toBe('NO');
  expect(customer.points).toEqual([
    { key: 'workDone', ok: true },
    { key: 'amountRight', ok: true },
    { key: 'paid', ok: true },
    { key: 'paidAmount', ok: false },
  ]);
});

test('a yes given for earlier details is shown as no longer covering the record', async () => {
  await add('a');
  await answer('a', agreed(50000));
  await correctRecord(db, 'a', { ...details, amountPaise: 60000 }, null);
  expect(await results('a')).toMatchObject({ customer: 'OLD' });
});

test('evidence compares each detail of the receipt with the record', async () => {
  await add('a', { paymentMethod: 'UPI' }, { receipt });
  expect(await results('a')).toMatchObject({ digital: 'YES', document: 'YES' });

  await correctRecord(db, 'a', { ...details, paymentMethod: 'UPI', amountPaise: 90000 }, null);
  const digital = (await getEvidence(db, 'a'))!.checks.find(({ key }) => key === 'digital')!;
  expect(digital.result).toBe('NO');
  expect(digital.points).toEqual([
    { key: 'receiptSuccess', ok: true },
    { key: 'receiptReference', ok: true },
    { key: 'receiptAmount', ok: false },
    { key: 'receiptDate', ok: true },
    { key: 'receiptMethod', ok: true },
  ]);
});

test('another record for the same amount, day and direction is shown as a possible repeat', async () => {
  await add('a');
  await add('same');
  await add('other-day', { occurredOn: '2026-12-01' });
  await add('cancelled');
  await setCancelled(db, 'cancelled', true);
  const evidence = (await getEvidence(db, 'a'))!;
  expect(evidence.twins.map(({ id }) => id)).toEqual(['same']);
  expect(await results('a')).toMatchObject({ duplicate: 'NO' });
});

test('a bill is kept as a document but does not make a payment digital', async () => {
  await addRecord(db, {
    id: 'a',
    direction: 'OUT',
    details: { ...details, category: 'BUSINESS_EXPENSE', paymentMethod: 'UPI' },
    bill: { fingerprint: 'bb', fileName: 'bb.jpg' },
  });
  expect(await getRecord(db, 'a')).toMatchObject({
    billFile: 'bb.jpg',
    source: 'MANUAL',
    evidenceStatus: 'WORKER_DECLARED',
  });
  expect(await results('a')).toMatchObject({ document: 'YES', digital: 'MISSING' });
});

test('one bill cannot support two expenses', async () => {
  const bill = { fingerprint: 'bb', fileName: 'bb.jpg' };
  await add('a', {}, { bill });
  await expect(add('b', {}, { bill })).rejects.toThrow();
  expect(await getRecord(db, 'b')).toBeNull();
});

test('records with receipts and answers survive the third upgrade', async () => {
  const old = openTestDatabase();
  await old.execAsync('PRAGMA foreign_keys = OFF;');
  await old.execAsync(migrations[0]);
  await old.execAsync(migrations[1]);
  await old.execAsync(`PRAGMA user_version = 2;
    INSERT INTO transactions VALUES ('a', 'KNK-1', 'IN', 'INR', 'RECEIPT', '2026-12-13T10:00:00Z');
    INSERT INTO transaction_versions VALUES
      ('a', 1, 40000, '2026-12-13', 'Blouse', 'UPI', 'WORK_INCOME', NULL, NULL, 0, NULL, 'now'),
      ('a', 2, 50000, '2026-12-13', 'Blouse', 'UPI', 'WORK_INCOME', NULL, NULL, 0, 'typo', 'now');
    INSERT INTO acknowledgements VALUES (1, 'a', 1, 'WORKER_PHONE_TAP', 'AGREED', 'en', NULL, 'now');
    INSERT INTO receipts VALUES ('a', 'aa', 'aa.png', 50000, '2026-12-13', '634712345678', 'SUCCESS', 'now');`);

  await migrate(old);

  expect(await getRecord(old, 'a')).toMatchObject({
    amountPaise: 50000,
    version: 2,
    evidenceStatus: 'DIGITALLY_RECORDED',
    workType: null,
    partPayment: false,
  });
  const { versions, acknowledgements } = await getHistory(old, 'a');
  expect(versions.map(({ reason }) => reason)).toEqual(['typo', null]);
  expect(acknowledgements[0]).toMatchObject({ outcome: 'AGREED', workDone: null, paidPaise: null });
  expect(await old.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
  for (const table of ['transaction_versions', 'acknowledgements', 'receipts', 'transactions']) {
    await expect(old.runAsync(`DELETE FROM ${table}`)).rejects.toThrow();
  }
});
