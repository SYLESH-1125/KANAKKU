import type { MoneyRecord } from '@/db/records';
import { familyMember, type FamilyMember } from '@/profile/family';
import type { Day } from '@/utils/dates';
import { readPaymentMessage, splitMessages, type PaymentMessage } from '@/utils/payment-message';

export type TimelineItem = {
  key: string;
  payment: PaymentMessage;
  /** A record already says this payment: the same bank number, or the same money on the same day. */
  saved: boolean;
  relative: FamilyMember | null;
};

export type TimelineDay = { day: Day | null; items: TimelineItem[] };

export type Timeline = {
  days: TimelineDay[];
  unreadable: number;
  inPaise: number;
  outPaise: number;
  waiting: number;
};

export function isSaved(payment: PaymentMessage, records: MoneyRecord[]): boolean {
  return records.some(
    (record) =>
      !record.cancelled &&
      ((payment.reference !== null &&
        (record.receiptReference === payment.reference ||
          (record.notes?.includes(payment.reference) ?? false))) ||
        (record.direction === payment.direction &&
          record.amountPaise === payment.amountPaise &&
          record.occurredOn === payment.occurredOn))
  );
}

/**
 * Pasted bank messages as a timeline: newest day first, then any whose day was not written. The
 * same message pasted twice shows once. Nothing here is saved; the worker saves each one.
 */
export function buildTimeline(
  text: string,
  records: MoneyRecord[],
  family: FamilyMember[],
  today: Day
): Timeline {
  const seen = new Set<string>();
  const items: TimelineItem[] = [];
  let unreadable = 0;
  for (const [index, message] of splitMessages(text).entries()) {
    const payment = readPaymentMessage(message, today);
    if (!payment) {
      unreadable += 1;
      continue;
    }
    const twin =
      payment.reference ??
      `${payment.direction}-${payment.amountPaise}-${payment.occurredOn}-${payment.name}`;
    if (seen.has(twin)) continue;
    seen.add(twin);
    items.push({
      key: String(index),
      payment,
      saved: isSaved(payment, records),
      relative: familyMember(family, payment.name, null),
    });
  }

  const byDay = new Map<Day | null, TimelineItem[]>();
  for (const item of items) {
    const day = item.payment.occurredOn;
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }
  const days = [...byDay.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b.localeCompare(a)))
    .map(([day, list]) => ({ day, items: list }));

  const total = (direction: 'IN' | 'OUT') =>
    items
      .filter(({ payment }) => payment.direction === direction)
      .reduce((sum, { payment }) => sum + payment.amountPaise, 0);
  return {
    days,
    unreadable,
    inPaise: total('IN'),
    outPaise: total('OUT'),
    waiting: items.filter(({ saved }) => !saved).length,
  };
}
