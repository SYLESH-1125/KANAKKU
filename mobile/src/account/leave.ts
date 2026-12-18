import type { SQLiteDatabase } from 'expo-sqlite';

import { inTransaction } from '@/db/transaction';
import { dropDraft } from '@/drafts/entry-draft';
import { forgetFamily } from '@/profile/family';
import { forgetProfile } from '@/profile/profile';
import { removeEverything } from '@/sync/bundles';
import { canSyncDeviceRecords, countWaiting, releaseRecords, syncNow, useSyncStatus } from '@/sync/sync';
import { forgetLook } from '@/theme/look';
import { removeKeptFiles } from '@/utils/receipt-file';

import { endSession, eraseAccount, forgetSession, useSession } from './session';

/**
 * Removes the worker's records from this phone, but only after the server has all of them.
 * False means something is not backed up yet, and nothing was removed.
 */
export async function logOut(db: SQLiteDatabase): Promise<boolean> {
  const { session } = useSession.getState();
  if (!session) return false;
  // The active account can have only server records while this device keeps a prior worker's
  // SQLite history. Sign out without touching those unrelated local records.
  if (!(await canSyncDeviceRecords(db, session.workerId))) {
    await endSession(session.token).catch(() => {});
    dropDraft('IN');
    dropDraft('OUT');
    await forgetSession();
    forgetProfile();
    forgetFamily();
    return true;
  }
  if (!(await syncNow(db))) return false;
  const removed = await inTransaction(db, async () => {
    // Nothing else can be saved now, so a record added since the backup is still noticed here.
    if ((await countWaiting(db)) > 0) return false;
    await removeEverything(db);
    return true;
  });
  if (!removed) return false;
  // If ending the session fails, it ends by itself later.
  await endSession(session.token).catch(() => {});
  await removeKeptFiles();
  dropDraft('IN');
  dropDraft('OUT');
  await forgetSession();
  useSyncStatus.setState({ state: 'idle', lastSyncedAt: null, waiting: 0 });
  forgetProfile();
  forgetLook();
  forgetFamily();
  return true;
}

/** Erases the server's copy. The records on this phone stay, and belong to no account. */
export async function deleteAccount(db: SQLiteDatabase): Promise<void> {
  const { session } = useSession.getState();
  if (!session) return;
  await eraseAccount(session.token);
  await forgetSession();
  await releaseRecords(db);
  useSyncStatus.setState({ state: 'idle', lastSyncedAt: null });
}
