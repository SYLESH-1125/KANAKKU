import type { Direction } from '@/db/records';
import type { Draft, DraftProblem } from '@/drafts/entry-draft';
import type { MessageKey } from '@/i18n';

/** The order of the questions. */
export const stepsFor = {
  IN: ['method', 'work', 'customer', 'payment', 'review'],
  OUT: ['category', 'spend', 'bill', 'review'],
} as const satisfies Record<Direction, string[]>;
export type StepName = (typeof stepsFor)[Direction][number];

export const stepTitles: Record<StepName, MessageKey> = {
  method: 'howReceived',
  work: 'stepWork',
  customer: 'stepCustomer',
  payment: 'stepPayment',
  category: 'stepSpend',
  spend: 'stepSpendMore',
  bill: 'stepBill',
  review: 'stepReview',
};

/** The mistakes each step can fix. They are shown there before the worker moves on. */
export const problemsIn: Partial<Record<StepName, DraftProblem[]>> = {
  work: ['descriptionError', 'dateOrderError'],
  customer: ['phoneError'],
  payment: ['amountError'],
  spend: ['amountError', 'descriptionError'],
  review: ['descriptionError', 'dateOrderError', 'phoneError', 'amountError'],
};

export type StepProps = {
  draft: Draft;
  change: (change: Partial<Draft>) => void;
  /** The mistakes to show now. Empty until Next has been pressed. */
  problems: DraftProblem[];
};
