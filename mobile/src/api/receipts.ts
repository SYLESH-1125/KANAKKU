import type { SavedReading } from '@/db/receipts';
import { isDay } from '@/utils/dates';

import { apiBaseUrl } from './base-url';

/** What the server read. `received` is true only when the receipt is clearly the receiver's own. */
export type ReceiptReading = SavedReading & {
  method: 'UPI' | 'BANK';
  received: boolean | null;
  payer: string | null;
  payee: string | null;
};

export type ReadProblem = 'OFFLINE' | 'BUSY' | 'UNREADABLE_FILE' | 'TOO_MANY_PAGES' | 'TOO_LARGE';

export class ReceiptNotRead extends Error {
  constructor(readonly problem: ReadProblem) {
    super(problem);
  }
}

const TIMEOUT_MS = 60_000;

export async function readReceipt(bytes: Uint8Array<ArrayBuffer>): Promise<ReceiptReading> {
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBaseUrl()}/receipts/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bytes,
      signal: timer.signal,
    });
    if (response.status === 413) throw new ReceiptNotRead('TOO_LARGE');
    const body = await response.json();
    if (response.ok) return checked(body);
    const code = body?.error?.code;
    throw new ReceiptNotRead(
      code === 'UNREADABLE_FILE' || code === 'TOO_MANY_PAGES' || code === 'BUSY' ? code : 'OFFLINE'
    );
  } catch (error) {
    throw error instanceof ReceiptNotRead ? error : new ReceiptNotRead('OFFLINE');
  } finally {
    clearTimeout(timeout);
  }
}

/** A malformed amount or day is treated as not read, so it can never support a record. */
function checked(body: ReceiptReading): ReceiptReading {
  return {
    ...body,
    amountPaise: Number.isSafeInteger(body.amountPaise) ? body.amountPaise : null,
    paidOn: body.paidOn && isDay(body.paidOn) ? body.paidOn : null,
  };
}
