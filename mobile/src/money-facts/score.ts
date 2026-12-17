import type { MoneyRecord } from '@/db/records';
import type { Day } from '@/utils/dates';

import { checkRecords } from './checks';
import { finishedMonths, isCountedWork, mean, spread } from './months';
import type { FamilyMember } from '@/profile/family';

import { findTrustWarnings } from './trust';

/**
 * KANAKKU Score, version 1. The parts and points come from docs/ARCHITECTURE.md. Every rule is
 * here in plain sight: there is no hidden model. Change the version whenever a rule changes.
 */
export const SCORE_VERSION = 2;

/** Below this many points that could be checked, a single number would mislead. */
export const ENOUGH_CHECKED = 60;
export const MONTHS_NEEDED = 3;
export const RECORDS_NEEDED = 5;

export const scoreParts = {
  regular: 15,
  steady: 15,
  evidence: 20,
  clean: 15,
  expenses: 10,
  loans: 10,
  left: 10,
  profile: 5,
} as const;

export type ScorePart = keyof typeof scoreParts;

/** Null points: there is not enough to judge this part. It is missing, not bad. */
export type ScoreLine = { part: ScorePart; points: number | null; of: number };

export type Score = {
  /** 0 to 100, or null while too little can be checked. */
  total: number | null;
  /** How many of the 100 points could be checked. */
  checked: number;
  lines: ScoreLine[];
};

const share = (value: number) => Math.min(1, Math.max(0, value));

/** How much each kind of proof counts. A bank account is not needed to earn most of it. */
export const proofWeight = {
  DIGITALLY_RECORDED: 1,
  FIELD_CORROBORATED: 1,
  /** The customer answered on their own phone. */
  CUSTOMER_LINK: 0.85,
  /** Someone tapped yes on the worker's phone. Anyone holding the phone could have. */
  ON_WORKERS_PHONE: 0.5,
  WORKER_DECLARED: 0.2,
} as const;

/** How much one record's proof counts. Doubtful proof counts as the worker's own word. */
export function proofOf(record: MoneyRecord, doubtful: ReadonlySet<string>): number {
  if (doubtful.has(record.id)) return proofWeight.WORKER_DECLARED;
  switch (record.evidenceStatus) {
    case 'DIGITALLY_RECORDED':
    case 'FIELD_CORROBORATED':
      return proofWeight[record.evidenceStatus];
    case 'CUSTOMER_CORROBORATED':
      return record.confirmMethod === 'CUSTOMER_LINK'
        ? proofWeight.CUSTOMER_LINK
        : proofWeight.ON_WORKERS_PHONE;
    case 'WORKER_DECLARED':
      return proofWeight.WORKER_DECLARED;
    default:
      return 0;
  }
}

export function scoreRecords(
  all: MoneyRecord[],
  profilePercent: number,
  today: Day,
  relatives: FamilyMember[] = []
): Score {
  // Money that went straight back to the same person was never earned, so it is left out.
  const warnings = findTrustWarnings(all, relatives);
  // Money sent straight back counts against the record; family money is just left out.
  const returned = new Set(warnings.returned.map(({ id }) => id));
  const left = new Set([...returned, ...warnings.family.map(({ id }) => id)]);
  const doubtful = new Set(warnings.sharedConfirmer.map(({ id }) => id));
  const records = all.map((record) =>
    left.has(record.id) ? { ...record, cancelled: true } : record
  );
  const months = finishedMonths(records, today);
  const incomes = months.map(({ income }) => income);
  const typical = mean(incomes);
  const enoughMonths = months.length >= MONTHS_NEEDED && typical > 0;

  const work = records.filter(isCountedWork);
  const workTotal = work.reduce((total, record) => total + record.amountPaise, 0);
  const counted = records.filter((record) => !record.cancelled);
  const enoughRecords = counted.length >= RECORDS_NEEDED;

  // Someone who writes down only income looks as if they spend nothing. That must not score.
  const spending = months.filter(({ expenses }) => expenses > 0);
  const knowsSpending = enoughMonths && spending.length >= MONTHS_NEEDED;
  const earnedThen = mean(spending.map(({ income }) => income));
  const spentThen = mean(spending.map(({ expenses }) => expenses));
  const repaidThen = mean(spending.map(({ repaid }) => repaid));

  const sumOf = (category: MoneyRecord['category']) =>
    counted
      .filter((record) => record.category === category)
      .reduce((total, record) => total + record.amountPaise, 0);
  const borrowed = sumOf('LOAN_RECEIVED');
  const repaid = sumOf('LOAN_REPAYMENT');

  // Each share runs from 0, the worst, to 1, the best. Null is "cannot be judged yet".
  const shares: Record<ScorePart, number | null> = {
    regular: enoughMonths ? incomes.filter((income) => income > 0).length / months.length : null,
    steady: enoughMonths ? share(1 - spread(incomes) / typical) : null,
    evidence:
      work.length >= RECORDS_NEEDED
        ? work.reduce(
            (total, record) => total + record.amountPaise * proofOf(record, doubtful),
            0
          ) / workTotal
        : null,
    clean: enoughRecords
      ? share(1 - 3 * ((suspectCount(records) + returned.size) / counted.length))
      : null,
    // Full points when half the income or less is spent, none when all of it is.
    expenses: knowsSpending && earnedThen > 0 ? share(2 * (1 - spentThen / earnedThen)) : null,
    // Only loans written down here are known. No loan records is unknown, not "no loans".
    loans:
      enoughMonths && borrowed > 0
        ? share(1 - Math.max(0, borrowed - repaid) / (6 * typical))
        : null,
    // Full points when 30% or more of the income is left after expenses and loan payments.
    left:
      knowsSpending && earnedThen > 0
        ? share((earnedThen - spentThen - repaidThen) / earnedThen / 0.3)
        : null,
    profile: share(profilePercent / 100),
  };

  const lines = (Object.keys(scoreParts) as ScorePart[]).map((part) => {
    const of = scoreParts[part];
    const value = shares[part];
    return { part, of, points: value === null ? null : Math.round(value * of) };
  });
  const known = lines.filter(({ points }) => points !== null);
  const checked = known.reduce((total, line) => total + line.of, 0);
  const points = known.reduce((total, line) => total + line.points!, 0);
  return {
    total: checked >= ENOUGH_CHECKED ? Math.round((points / checked) * 100) : null,
    checked,
    lines,
  };
}

/** Records that are disputed, or are the second copy of what looks like one payment. */
function suspectCount(records: MoneyRecord[]): number {
  const { repeats, disputed } = checkRecords(records);
  const ids = new Set(disputed.map(({ id }) => id));
  for (const group of repeats) for (const { id } of group.slice(1)) ids.add(id);
  return ids.size;
}

export type ScoreLevel = 'GOOD' | 'FAIR' | 'WEAK';

export const levelOf = (total: number): ScoreLevel =>
  total >= 75 ? 'GOOD' : total >= 50 ? 'FAIR' : 'WEAK';
