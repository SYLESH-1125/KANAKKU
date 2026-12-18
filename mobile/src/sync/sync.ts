import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';

import { forgetSession, useSession, type Session } from '@/account/session';
import { ApiError, request } from '@/api/client';
import { inTransaction } from '@/db/transaction';
import { profileToSend, storeProfile, type ProfileCopy } from '@/profile/profile';
import { keptBytes } from '@/utils/receipt-file';

import { readBundle, storeBundles, type Bundle } from './bundles';

type Status = {
  state: 'idle' | 'syncing' | 'offline' | 'failed';
  lastSyncedAt: string | null;
  /** Records the server does not have yet. */
  waiting: number;
  /** Goes up when records arrive, so open screens read them again. */
  revision: number;
};

export const useSyncStatus = create<Status>()(() => ({
  state: 'idle',
  lastSyncedAt: null,
  waiting: 0,
  revision: 0,
}));

type Reply = {
  cursor: number;
  records: Bundle[];
  hasMore: boolean;
  profile: ProfileCopy | null;
  wantedFiles: string[];
};

const PER_REQUEST = 20;

type StateKey = 'owner' | 'phone' | 'cursor';

async function readState(db: SQLiteDatabase, key: StateKey) {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM sync_state WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

const writeState = (db: SQLiteDatabase, key: StateKey, value: string) =>
  db.runAsync('INSERT OR REPLACE INTO sync_state VALUES (?, ?)', key, value);

export async function countWaiting(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM outbox');
  const waiting = row?.n ?? 0;
  useSyncStatus.setState({ waiting });
  return waiting;
}

export async function canSyncDeviceRecords(db: SQLiteDatabase, workerId: string): Promise<boolean> {
  return (await readState(db, 'owner')) === workerId;
}

/** Save this worker's profile without uploading previous-device records owned by someone else. */
export async function syncProfileOnly(): Promise<boolean> {
  const session = useSession.getState().session;
  if (!session) return false;
  try {
    const reply = await request<Reply>('/sync', {
      method: 'POST', token: session.token,
      json: { cursor: 0, records: [], profile: profileToSend() },
    });
    if (useSession.getState().session?.token !== session.token) return false;
    if (reply.profile) storeProfile(reply.profile);
    return true;
  } catch { return false; }
}

/**
 * False when the records on this phone belong to a different number. They are never mixed. The
 * A different account can still sign in; its financial API data is kept separate from these
 * previous-device records. False tells callers to skip this device's legacy sync.
 */
export async function claimRecords(
  db: SQLiteDatabase,
  { workerId, phone }: Pick<Session, 'workerId' | 'phone'>
): Promise<boolean> {
  const owner = await readState(db, 'owner');
  if (owner === workerId) return true;
  // A different worker ID is a different account even if the phone number was later reused.
  // Never reassign this device's existing records during login.
  if (owner !== null) return false;
  const existing = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM transactions');
  if ((existing?.n ?? 0) > 0) return false;
  await writeState(db, 'owner', workerId);
  await writeState(db, 'phone', phone);
  return true;
}

/** After the account is erased, the records here belong to nobody and could start a new one. */
export async function releaseRecords(db: SQLiteDatabase): Promise<void> {
  await inTransaction(db, () =>
    db.execAsync(`DELETE FROM sync_state; DELETE FROM outbox;
      INSERT INTO outbox SELECT id, hex(randomblob(8)) FROM transactions;`)
  );
}

let running: Promise<boolean> | null = null;
let runningForToken: string | null = null;

/** Sends what is new here, then stores what is new there. True when both sides are the same. */
export function syncNow(db: SQLiteDatabase): Promise<boolean> {
  const session = useSession.getState().session;
  const token = session?.token;
  if (!token || !session) return Promise.resolve(false);
  if (running && runningForToken === token) return running;
  if (running) return running.then(() => syncNow(db));
  runningForToken = token;
  running = run(db).finally(() => {
    running = null;
    runningForToken = null;
  });
  return running;
}

async function run(db: SQLiteDatabase): Promise<boolean> {
  const { session } = useSession.getState();
  if (!session) return false;
  if ((await readState(db, 'owner')) !== session.workerId) return false;
  useSyncStatus.setState({ state: 'syncing' });
  try {
    let more = true;
    while (more) more = await exchange(db, session);
    const waiting = await countWaiting(db);
    useSyncStatus.setState({ state: 'idle', lastSyncedAt: new Date().toISOString() });
    return waiting === 0;
  } catch (error) {
    await countWaiting(db).catch(() => {});
    if (error instanceof ApiError && error.status === 401) await forgetSession();
    const offline = error instanceof ApiError && ['OFFLINE', 'BACKEND_UNREACHABLE', 'NETWORK_TIMEOUT'].includes(error.code);
    useSyncStatus.setState({ state: offline ? 'offline' : 'failed' });
    return false;
  }
}

/** One request and its reply. True when there is more to send or receive. */
async function exchange(db: SQLiteDatabase, { token }: Session): Promise<boolean> {
  const queue = await db.getAllAsync<{ id: string; mark: string }>(
    'SELECT transaction_id AS id, mark FROM outbox ORDER BY rowid LIMIT ?',
    PER_REQUEST
  );
  const records: Bundle[] = [];
  for (const { id } of queue) {
    const bundle = await readBundle(db, id);
    if (bundle) records.push(bundle);
  }
  const reply = await request<Reply>('/sync', {
    method: 'POST',
    token,
    json: {
      cursor: Number((await readState(db, 'cursor')) ?? 0),
      records,
      profile: profileToSend(),
    },
    timeoutMs: 60_000,
  });
  if (useSession.getState().session?.token !== token) throw new ApiError('SESSION_CHANGED');

  const stored = await inTransaction(db, async () => {
    for (const { id, mark } of queue) {
      await db.runAsync('DELETE FROM outbox WHERE transaction_id = ? AND mark = ?', id, mark);
    }
    // A record changed here while this request was away is sent again next. The server then
    // returns the two histories merged, so its copy is not needed now.
    const changed = new Set(
      (await db.getAllAsync<{ id: string }>('SELECT transaction_id AS id FROM outbox')).map(
        ({ id }) => id
      )
    );
    const count = await storeBundles(
      db,
      reply.records.filter(({ transaction }) => !changed.has(transaction.id))
    );
    await writeState(db, 'cursor', String(reply.cursor));
    return count;
  });
  if (reply.profile) storeProfile(reply.profile);
  if (stored > 0) useSyncStatus.setState(({ revision }) => ({ revision: revision + 1 }));

  await sendFiles(db, token, reply.wantedFiles);
  return reply.hasMore || (await countWaiting(db)) > 0;
}

/** Photos the server does not have. Another phone may hold some of them, so missing is normal. */
async function sendFiles(db: SQLiteDatabase, token: string, wanted: string[]) {
  for (const fingerprint of wanted) {
    const row = await db.getFirstAsync<{ name: string }>(
      `SELECT file_name AS name FROM receipts WHERE fingerprint = ?
       UNION ALL SELECT file_name FROM bills WHERE fingerprint = ?`,
      fingerprint,
      fingerprint
    );
    const bytes = row && (await keptBytes(row.name).catch(() => null));
    if (!bytes) continue;
    await request<void>(`/files/${fingerprint}`, {
      method: 'PUT',
      token,
      bytes,
      timeoutMs: 120_000,
    });
  }
}
