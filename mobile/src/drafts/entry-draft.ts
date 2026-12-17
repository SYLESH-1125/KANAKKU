import 'expo-sqlite/localStorage/install';

import * as Crypto from 'expo-crypto';
import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { Direction, RecordDetails } from '@/db/records';
import { isDay, toDay } from '@/utils/dates';
import { parseMoney } from '@/utils/money';
import { parsePhone } from '@/utils/phone';

const day = z.string().refine(isDay);

const shape = z.object({
  /** Becomes the record's id, so pressing Save twice, even after a restart, saves once. */
  id: z.string().min(1),
  step: z.string(),
  paymentMethod: z.enum(['CASH', 'UPI', 'BANK', 'OTHER']),
  category: z.enum([
    'WORK_INCOME',
    'OTHER_INCOME',
    'LOAN_RECEIVED',
    'LOAN_REPAYMENT',
    'PERSONAL_TRANSFER',
    'REIMBURSEMENT',
    'BUSINESS_EXPENSE',
    'HOUSEHOLD_EXPENSE',
  ]),
  workType: z.string().nullable(),
  description: z.string(),
  orderedOn: day.nullable(),
  completedOn: day.nullable(),
  customerName: z.string(),
  customerPhone: z.string(),
  repeatCustomer: z.enum(['YES', 'NO']).nullable(),
  amount: z.string(),
  occurredOn: day,
  part: z.enum(['FULL', 'PART']),
  notes: z.string(),
  bill: z.object({ fingerprint: z.string(), fileName: z.string() }).nullable(),
});

/** An entry as it is being typed. It is not a record, and never counts in any total. */
export type Draft = z.infer<typeof shape>;

type Drafts = Record<Direction, Draft | null>;
const none: Drafts = { IN: null, OUT: null };

export const useDrafts = create<Drafts>()(
  persist(() => none, {
    name: 'kanakku.drafts',
    storage: createJSONStorage(() => localStorage),
    merge: (saved) => {
      const checked = z
        .object({ IN: shape.nullable().catch(null), OUT: shape.nullable().catch(null) })
        .safeParse(saved);
      return checked.success ? checked.data : none;
    },
  })
);

export const newDraft = (direction: Direction): Draft => ({
  id: Crypto.randomUUID(),
  step: '',
  paymentMethod: 'CASH',
  category: direction === 'IN' ? 'WORK_INCOME' : 'BUSINESS_EXPENSE',
  workType: null,
  description: '',
  orderedOn: null,
  completedOn: null,
  customerName: '',
  customerPhone: '',
  repeatCustomer: null,
  amount: '',
  occurredOn: toDay(new Date()),
  part: 'FULL',
  notes: '',
  bill: null,
});

export function changeDraft(direction: Direction, change: Partial<Draft>) {
  const current = useDrafts.getState()[direction] ?? newDraft(direction);
  useDrafts.setState({ [direction]: { ...current, ...change } });
}

export const dropDraft = (direction: Direction) => useDrafts.setState({ [direction]: null });

/** Worth offering to continue: something was typed, not only a button tapped. */
export const isStarted = (draft: Draft | null): draft is Draft =>
  draft !== null &&
  [draft.description, draft.amount, draft.customerName, draft.notes].some((text) => text.trim());

export type DraftProblem =
  | 'descriptionError'
  | 'dateOrderError'
  | 'phoneError'
  | 'amountError';

/** Everything that stops this draft from being saved. */
export function draftProblems(draft: Draft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  if (!draft.description.trim()) problems.push('descriptionError');
  if (draft.orderedOn && draft.completedOn && draft.completedOn < draft.orderedOn) {
    problems.push('dateOrderError');
  }
  if (draft.customerPhone.trim() && !parsePhone(draft.customerPhone)) problems.push('phoneError');
  if (parseMoney(draft.amount) === null) problems.push('amountError');
  return problems;
}

/** Null while something is missing or wrong. */
export function draftDetails(draft: Draft): RecordDetails | null {
  const amountPaise = parseMoney(draft.amount);
  if (amountPaise === null || draftProblems(draft).length > 0) return null;
  const earned = draft.category === 'WORK_INCOME';
  return {
    amountPaise,
    occurredOn: draft.occurredOn,
    description: draft.description.trim(),
    paymentMethod: draft.paymentMethod,
    category: draft.category,
    customerName: draft.customerName.trim() || null,
    customerPhone: draft.customerPhone.trim() ? parsePhone(draft.customerPhone) : null,
    // Asked only about work. Left out if the kind of money was changed afterwards.
    workType: earned ? draft.workType : null,
    orderedOn: earned ? draft.orderedOn : null,
    completedOn: earned ? draft.completedOn : null,
    repeatCustomer: earned && draft.repeatCustomer ? draft.repeatCustomer === 'YES' : null,
    partPayment: draft.part === 'PART',
    notes: draft.notes.trim() || null,
  };
}
