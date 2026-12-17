import type { SQLiteDatabase } from 'expo-sqlite';

import type { WorkCapture, WorkCaptureResult } from '@/api/stage1';

export type Stage1CaptureRow = {
  client_request_id: string;
  payload: string;
  state: 'PENDING' | 'SYNCED' | 'FAILED';
  created_at: string;
  updated_at: string;
  last_error: string | null;
  server_capture_id: string | null;
  server_work_event_id: string | null;
  outbox_event_id: string | null;
};

export async function saveStage1Capture(db: SQLiteDatabase, capture: WorkCapture): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO stage1_capture_queue
      (client_request_id, payload, state, created_at, updated_at)
     VALUES (?, ?, 'PENDING', ?, ?)
     ON CONFLICT(client_request_id) DO NOTHING`,
    capture.envelope.clientRequestId,
    JSON.stringify(capture),
    now,
    now
  );
}

export const getStage1Captures = (db: SQLiteDatabase) =>
  db.getAllAsync<Stage1CaptureRow>(
    'SELECT * FROM stage1_capture_queue ORDER BY created_at DESC LIMIT 30'
  );

export const getPendingStage1Captures = (db: SQLiteDatabase) =>
  db.getAllAsync<Stage1CaptureRow>(
    "SELECT * FROM stage1_capture_queue WHERE state IN ('PENDING', 'FAILED') ORDER BY created_at ASC"
  );

export async function markStage1CaptureSynced(
  db: SQLiteDatabase,
  requestId: string,
  result: WorkCaptureResult
): Promise<void> {
  await db.runAsync(
    `UPDATE stage1_capture_queue SET state = 'SYNCED', updated_at = ?, last_error = NULL,
       server_capture_id = ?, server_work_event_id = ?, outbox_event_id = ?
     WHERE client_request_id = ?`,
    new Date().toISOString(),
    result.captureId,
    result.workEventId,
    result.outboxEventId,
    requestId
  );
}

export async function markStage1CaptureFailed(
  db: SQLiteDatabase,
  requestId: string,
  error: string
): Promise<void> {
  await db.runAsync(
    `UPDATE stage1_capture_queue SET state = 'FAILED', updated_at = ?, last_error = ?
     WHERE client_request_id = ?`,
    new Date().toISOString(),
    error.slice(0, 80),
    requestId
  );
}

export function readStage1Capture(row: Stage1CaptureRow): WorkCapture {
  return JSON.parse(row.payload) as WorkCapture;
}
