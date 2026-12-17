import type { MoneyRecord } from '@/db/records';
import { familyMember, type FamilyMember } from '@/profile/family';
import { daysBetween } from '@/utils/dates';

import { isCountedWork } from './months';

/** How close in days money going out must be to count as the same money going back. */
export const RETURN_DAYS = 7;
/** How much of the money must go back to the same person. */
export const RETURN_SHARE = 0.8;
/** One person paying more than this share of the work income is worth knowing. */
export const MAIN_PAYER_SHARE = 0.5;
export const MAIN_PAYER_RECORDS = 5;

export type TrustWarnings = {
  /** Work income from the worker's own family. Family money is not earnings. */
  family: MoneyRecord[];
  /** Work income whose money went back to the same person within a week. It is not earnings. */
  returned: MoneyRecord[];
  /** Customer-link answers where one number or phone answered for different customers. */
  sharedConfirmer: MoneyRecord[];
  /** The person who paid most of the work income, when one person paid more than half. */
  mainPayer: { name: string; share: number } | null;
};

/** The same person however the name was typed: case, spaces and dots do not matter. */
export const personKey = (name: string | null) =>
  name ? name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || null : null;

/** Patterns that can make income look larger or better proven than it is. */
export function findTrustWarnings(
  records: MoneyRecord[],
  relatives: FamilyMember[] = []
): TrustWarnings {
  const counted = records.filter((record) => !record.cancelled);
  const work = counted.filter(isCountedWork);
  return {
    family: work.filter(
      (record) => familyMember(relatives, record.customerName, record.customerPhone) !== null
    ),
    returned: moneyThatWentBack(work, counted),
    sharedConfirmer: sharedConfirmers(work),
    mainPayer: mainPayer(work),
  };
}

function moneyThatWentBack(work: MoneyRecord[], counted: MoneyRecord[]): MoneyRecord[] {
  const out = counted.filter((record) => record.direction === 'OUT');
  const used = new Set<string>();
  return work.filter((income) => {
    const person = personKey(income.customerName);
    if (!person) return false;
    const back = out.find(
      (payment) =>
        !used.has(payment.id) &&
        personKey(payment.customerName) === person &&
        Math.abs(daysBetween(income.occurredOn, payment.occurredOn)) <= RETURN_DAYS &&
        payment.amountPaise >= income.amountPaise * RETURN_SHARE
    );
    if (back) used.add(back.id);
    return back !== undefined;
  });
}

function sharedConfirmers(work: MoneyRecord[]): MoneyRecord[] {
  const answered = work.filter(
    (record) =>
      record.evidenceStatus === 'CUSTOMER_CORROBORATED' && record.confirmMethod === 'CUSTOMER_LINK'
  );
  const flagged = new Set<string>();
  for (const code of ['confirmer', 'confirmDevice'] as const) {
    const groups = new Map<string, MoneyRecord[]>();
    for (const record of answered) {
      const value = record[code];
      if (value) groups.set(value, [...(groups.get(value) ?? []), record]);
    }
    for (const group of groups.values()) {
      // A customer with no name could be anyone, so each one counts as a different person.
      const people = new Set(group.map((record) => personKey(record.customerName) ?? record.id));
      if (people.size > 1) for (const { id } of group) flagged.add(id);
    }
  }
  return answered.filter(({ id }) => flagged.has(id));
}

function mainPayer(work: MoneyRecord[]): TrustWarnings['mainPayer'] {
  if (work.length < MAIN_PAYER_RECORDS) return null;
  const total = work.reduce((sum, record) => sum + record.amountPaise, 0);
  const byPerson = new Map<string, { name: string; paise: number }>();
  for (const record of work) {
    const key = personKey(record.customerName);
    if (!key) continue;
    const now = byPerson.get(key) ?? { name: record.customerName!.trim(), paise: 0 };
    byPerson.set(key, { ...now, paise: now.paise + record.amountPaise });
  }
  const top = [...byPerson.values()].sort((a, b) => b.paise - a.paise)[0];
  if (!top || total === 0) return null;
  const share = top.paise / total;
  return share > MAIN_PAYER_SHARE ? { name: top.name, share } : null;
}
