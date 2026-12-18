import type { SQLiteDatabase } from 'expo-sqlite';

import type { WorkCapture } from '@/api/stage1';
import { openTestDatabase } from '@/testing/node-database';

import { getPendingStage1Captures, getStage1Captures, saveStage1Capture } from './stage1-capture';
import { migrate } from './schema';

let db: SQLiteDatabase;

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});

afterEach(async () => { await db.closeAsync(); });

const capture = (id: string) => ({ envelope: { clientRequestId: id } }) as WorkCapture;

test('pending financial captures belong only to the authenticated worker', async () => {
  await saveStage1Capture(db, 'worker-meena', capture('meena-1'));
  await saveStage1Capture(db, 'worker-arun', capture('arun-1'));
  expect((await getPendingStage1Captures(db, 'worker-meena')).map((row) => row.client_request_id)).toEqual(['meena-1']);
  expect((await getStage1Captures(db, 'worker-arun')).map((row) => row.client_request_id)).toEqual(['arun-1']);
});

test('unowned earlier device captures remain preserved but cannot be retried under another account', async () => {
  await db.runAsync(
    "INSERT INTO stage1_capture_queue (client_request_id,payload,state,created_at,updated_at) VALUES (?,?,'FAILED',?,?)",
    'legacy-1', '{}', '2026-12-18', '2026-12-18',
  );
  expect(await getPendingStage1Captures(db, 'worker-meena')).toEqual([]);
  expect(await db.getFirstAsync('SELECT client_request_id FROM stage1_capture_queue WHERE client_request_id = ?', 'legacy-1')).toBeTruthy();
});
