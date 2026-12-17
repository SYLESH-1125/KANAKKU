import type { SQLiteDatabase } from 'expo-sqlite';

import { deleteAccount, logOut } from '@/account/leave';
import { useSession } from '@/account/session';
import { ApiError } from '@/api/client';
import {
  addAcknowledgement,
  addRecord,
  correctRecord,
  getHistory,
  getRecord,
  listRecords,
  type RecordDetails,
} from '@/db/records';
import { migrate, migrations } from '@/db/schema';
import { emptyProfile, updateProfile, useProfile } from '@/profile/profile';
import { agreed } from '@/testing/answers';
import { openTestDatabase } from '@/testing/node-database';

import { readBundle, type Bundle } from './bundles';
import { claimRecords, countWaiting, syncNow, useSyncStatus } from './sync';

jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
  getRandomBytes: (n: number) => jest.requireActual('node:crypto').randomBytes(n),
}));
jest.mock('expo-secure-store', () => {
  const kept = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => kept.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void kept.set(key, value),
    deleteItemAsync: async (key: string) => void kept.delete(key),
  };
});
const mockPhotos = new Map<string, Uint8Array>();
jest.mock('@/utils/receipt-file', () => ({
  keptBytes: async (name: string) => mockPhotos.get(name) ?? null,
  removeKeptFiles: async () => mockPhotos.clear(),
}));

type Body = { cursor: number; records: Bundle[]; profile: unknown };
const mockServer = jest.fn<Promise<unknown>, [string, { json?: Body; bytes?: Uint8Array }]>();
jest.mock('@/api/client', () => ({
  ...jest.requireActual('@/api/client'),
  request: (...args: [string, { json?: Body }]) => mockServer(...args),
}));

const reply = (change: object = {}) => ({
  cursor: 1,
  records: [],
  hasMore: false,
  profile: null,
  wantedFiles: [],
  ...change,
});
const sent = (call = 0) => mockServer.mock.calls[call][1].json!;

const details: RecordDetails = {
  amountPaise: 50000,
  occurredOn: '2026-12-13',
  description: 'Blouse stitching',
  paymentMethod: 'UPI',
  category: 'WORK_INCOME',
  customerName: 'Lakshmi',
  customerPhone: null,
  repeatCustomer: true,
};
const print = 'a'.repeat(64);
const receipt = {
  fingerprint: print,
  fileName: `${print}.png`,
  reading: {
    amountPaise: 50000,
    paidOn: '2026-12-13',
    reference: '634712345678',
    outcome: 'SUCCESS' as const,
  },
};

const meena = { workerId: 'w', phone: '+919876543210' };
const other = { workerId: 'x', phone: '+919876500000' };

let db: SQLiteDatabase;
const add = (id: string, more: object = {}) =>
  addRecord(db, { id, direction: 'IN', details, ...more });

beforeEach(async () => {
  mockServer.mockReset().mockResolvedValue(reply());
  mockPhotos.clear();
  useProfile.setState(emptyProfile);
  useSession.setState({ session: { token: 't', workerId: 'w', phone: '+919876543210' } });
  useSyncStatus.setState({ state: 'idle', lastSyncedAt: null, waiting: 0, revision: 0 });
  db = openTestDatabase();
  await migrate(db);
});

test('without an account nothing is sent', async () => {
  useSession.setState({ session: null });
  await add('a');
  expect(await syncNow(db)).toBe(false);
  expect(mockServer).not.toHaveBeenCalled();
});

test('a record is sent whole, once, and then nothing is waiting', async () => {
  await add('a', { receipt });
  await addAcknowledgement(db, {
    transactionId: 'a',
    version: 1,
    answers: agreed(50000),
    language: 'ta',
    signature: null,
  });
  expect(await countWaiting(db)).toBe(1);

  expect(await syncNow(db)).toBe(true);

  const [record] = sent().records;
  expect(record.transaction).toMatchObject({ id: 'a', source: 'RECEIPT', direction: 'IN' });
  expect(record.versions[0]).toMatchObject({
    amountPaise: 50000,
    repeatCustomer: true,
    partPayment: false,
    cancelled: false,
    notes: null,
  });
  expect(record.acknowledgements[0]).toMatchObject({ workDone: true, paidPaise: 50000 });
  expect(record.receipt).toMatchObject({ readReference: '634712345678', readOutcome: 'SUCCESS' });
  expect(await countWaiting(db)).toBe(0);

  await syncNow(db);
  expect(sent(1)).toMatchObject({ records: [], cursor: 1 });
});

test('offline keeps everything waiting, and the next try sends it', async () => {
  await add('a');
  mockServer.mockRejectedValueOnce(new ApiError('OFFLINE'));
  expect(await syncNow(db)).toBe(false);
  expect(useSyncStatus.getState()).toMatchObject({ state: 'offline', waiting: 1 });
  expect(await syncNow(db)).toBe(true);
  expect(sent(1).records).toHaveLength(1);
});

test('a correction made while the record is being sent is sent again, not lost', async () => {
  await add('a');
  mockServer.mockImplementationOnce(async (_, { json }) => {
    await correctRecord(db, 'a', { ...details, amountPaise: 60000 }, 'typo');
    // The server answers with the copy it had before the correction.
    return reply({ records: json!.records });
  });
  expect(await syncNow(db)).toBe(true);
  expect(sent(1).records[0].versions).toHaveLength(2);
  expect((await getRecord(db, 'a'))?.amountPaise).toBe(60000);
});

test('records from another phone arrive with their history and stay protected', async () => {
  const other = openTestDatabase();
  await migrate(other);
  await addRecord(other, { id: 'b', direction: 'IN', details, receipt });
  await correctRecord(other, 'b', { ...details, notes: 'Blue' }, 'added a note');
  const bundle = await readBundle(other, 'b');
  mockServer.mockResolvedValueOnce(reply({ records: [bundle] }));

  await syncNow(db);

  expect(await getRecord(db, 'b')).toEqual(await getRecord(other, 'b'));
  expect((await getHistory(db, 'b')).versions).toEqual((await getHistory(other, 'b')).versions);
  expect(useSyncStatus.getState().revision).toBe(1);
  // It came from the server, so it is not sent back.
  expect(await countWaiting(db)).toBe(0);
  for (const query of ['DELETE FROM transactions', 'UPDATE transaction_versions SET version = 9']) {
    await expect(db.runAsync(query)).rejects.toThrow('Saved records cannot be changed');
  }
});

test('a payment saved on WhatsApp arrives like any other record, marked as sent on WhatsApp', async () => {
  const other = openTestDatabase();
  await migrate(other);
  await addRecord(other, { id: 'wa', direction: 'IN', details, receipt });
  const bundle = (await readBundle(other, 'wa'))!;
  const fromWhatsApp = { ...bundle, transaction: { ...bundle.transaction, source: 'WHATSAPP' } };
  mockServer.mockResolvedValueOnce(reply({ records: [fromWhatsApp] }));

  await syncNow(db);

  const record = await getRecord(db, 'wa');
  expect(record?.source).toBe('WHATSAPP');
  expect(record?.evidenceStatus).toBe((await getRecord(other, 'wa'))?.evidenceStatus);
  expect(await countWaiting(db)).toBe(0);
});

test("a customer's answer from their own phone changes the record here", async () => {
  await add('a');
  const bundle = (await readBundle(db, 'a'))!;
  const answer = {
    version: 1,
    method: 'CUSTOMER_LINK',
    outcome: 'AGREED',
    language: 'en',
    signature: null,
    workDone: true,
    amountRight: true,
    paid: true,
    paidPaise: 50000,
    answeredAt: '2026-12-14T10:00:00.000Z',
  };
  mockServer.mockResolvedValueOnce(reply({ records: [{ ...bundle, acknowledgements: [answer] }] }));
  await syncNow(db);
  expect((await getRecord(db, 'a'))?.evidenceStatus).toBe('CUSTOMER_CORROBORATED');
});

test('the same copy coming back changes nothing on the screen', async () => {
  await add('a');
  mockServer.mockImplementationOnce(async (_, { json }) => reply({ records: json!.records }));
  await syncNow(db);
  expect(useSyncStatus.getState().revision).toBe(0);
});

test('a reply that cannot be stored leaves this phone exactly as it was', async () => {
  await add('a');
  const before = await readBundle(db, 'a');
  const broken = { ...before!, versions: [{ ...before!.versions[0], amountPaise: -5 }] };
  mockServer.mockResolvedValueOnce(reply({ records: [broken], cursor: 99 }));
  expect(await syncNow(db)).toBe(false);
  expect(useSyncStatus.getState()).toMatchObject({ state: 'failed', waiting: 1 });
  expect(await readBundle(db, 'a')).toEqual(before);
  await expect(db.runAsync('DELETE FROM transactions')).rejects.toThrow();
  await syncNow(db);
  expect(sent(1).cursor).toBe(0);
});

test('saving a record while sync stores others works, and both are kept', async () => {
  const other = openTestDatabase();
  await migrate(other);
  await addRecord(other, { id: 'b', direction: 'IN', details });
  const bundle = await readBundle(other, 'b');
  mockServer.mockResolvedValueOnce(reply({ records: [bundle] }));
  await Promise.all([syncNow(db), add('a'), add('c')]);
  expect((await listRecords(db)).map(({ id }) => id).sort()).toEqual(['a', 'b', 'c']);
});

test('many records go in parts', async () => {
  for (let n = 0; n < 45; n++) await add(`r${n}`);
  await syncNow(db);
  expect(mockServer.mock.calls.map(([, { json }]) => json!.records.length)).toEqual([20, 20, 5]);
});

test('photos the server asks for are sent, and missing ones do not stop sync', async () => {
  await add('a', { receipt });
  mockPhotos.set(receipt.fileName, Uint8Array.of(1, 2));
  mockServer.mockResolvedValueOnce(reply({ wantedFiles: [print, 'b'.repeat(64)] }));
  expect(await syncNow(db)).toBe(true);
  expect(mockServer.mock.calls[1]).toMatchObject([
    `/files/${print}`,
    { bytes: Uint8Array.of(1, 2) },
  ]);
});

test('answers about the worker go to the account, and newer ones come back', async () => {
  updateProfile({ name: 'Meena' });
  mockServer.mockResolvedValueOnce(
    reply({
      profile: {
        data: { name: 'Meena S', state: 'Kerala' },
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
    })
  );
  await syncNow(db);
  expect(sent().profile).toMatchObject({ data: { name: 'Meena' } });
  expect(JSON.stringify(sent().profile)).not.toContain('welcomed');
  expect(useProfile.getState()).toMatchObject({
    name: 'Meena S',
    state: 'Kerala',
    welcomed: false,
  });
});

test('an ended session asks for login and keeps the records', async () => {
  await add('a');
  mockServer.mockRejectedValueOnce(new ApiError('SIGN_IN', 401));
  expect(await syncNow(db)).toBe(false);
  expect(useSession.getState().session).toBeNull();
  expect(await countWaiting(db)).toBe(1);
});

test('records of one account are never mixed into another', async () => {
  expect(await claimRecords(db, meena)).toBe(true);
  expect(await claimRecords(db, meena)).toBe(true);
  expect(await claimRecords(db, other)).toBe(false);
});

test('after the account is erased on another phone, the same number can start again here', async () => {
  await add('a');
  await claimRecords(db, meena);
  await syncNow(db);
  expect(await countWaiting(db)).toBe(0);

  expect(await claimRecords(db, { ...meena, workerId: 'a new account' })).toBe(true);

  mockServer.mockClear();
  await syncNow(db);
  expect(sent()).toMatchObject({ cursor: 0, records: [{ transaction: { id: 'a' } }] });
});

test('logging out offline removes nothing', async () => {
  await add('a');
  mockServer.mockRejectedValue(new ApiError('OFFLINE'));
  expect(await logOut(db)).toBe(false);
  expect(await getRecord(db, 'a')).not.toBeNull();
  expect(useSession.getState().session).not.toBeNull();
});

test('a record saved just after the backup, before the phone is emptied, stops logging out', async () => {
  await add('a');
  let late: Promise<void> | undefined;
  const stop = useSyncStatus.subscribe(({ state }) => {
    if (state === 'idle') late ??= add('late');
  });
  expect(await logOut(db)).toBe(false);
  stop();
  await late;
  expect((await listRecords(db)).map(({ id }) => id).sort()).toEqual(['a', 'late']);
  expect(useSession.getState().session).not.toBeNull();
});

test('logging out after a backup leaves the phone empty and ready for anyone', async () => {
  await add('a', { receipt });
  updateProfile({ name: 'Meena', welcomed: true });
  await claimRecords(db, meena);
  expect(await logOut(db)).toBe(true);
  expect(await listRecords(db)).toEqual([]);
  expect(await countWaiting(db)).toBe(0);
  expect(useProfile.getState()).toEqual(emptyProfile);
  expect(await claimRecords(db, other)).toBe(true);
  await add('new');
  await expect(db.runAsync('DELETE FROM transactions')).rejects.toThrow();
});

test('deleting the account keeps the records here, ready for a new account', async () => {
  await add('a');
  await claimRecords(db, meena);
  await syncNow(db);
  await deleteAccount(db);
  expect(mockServer).toHaveBeenLastCalledWith('/account', { method: 'DELETE', token: 't' });
  expect(await getRecord(db, 'a')).not.toBeNull();
  expect(await countWaiting(db)).toBe(1);
  expect(await claimRecords(db, other)).toBe(true);
});

test('records saved before accounts existed survive the upgrade and wait to be sent', async () => {
  const old = openTestDatabase();
  await old.execAsync('PRAGMA foreign_keys = OFF;');
  for (const migration of migrations.slice(0, 3)) await old.execAsync(migration);
  await old.execAsync(`PRAGMA user_version = 3;
    INSERT INTO transactions VALUES ('a', 'KNK-1', 'IN', 'INR', 'MANUAL', '2026-12-13T10:00:00Z');
    INSERT INTO transaction_versions VALUES ('a', 1, 50000, '2026-12-13', 'Blouse', 'CASH',
      'WORK_INCOME', NULL, NULL, 0, NULL, 'now', 'TAILOR', NULL, NULL, 1, 0, NULL);
    INSERT INTO acknowledgements VALUES
      (7, 'a', 1, 'WORKER_PHONE_TAP', 'AGREED', 'en', NULL, 'now', 1, 1, 1, 50000);`);
  await migrate(old);
  expect((await getRecord(old, 'a'))?.evidenceStatus).toBe('CUSTOMER_CORROBORATED');
  expect(await countWaiting(old)).toBe(1);
  expect(await old.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
});
