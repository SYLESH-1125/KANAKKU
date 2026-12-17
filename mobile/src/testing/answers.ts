import type { CustomerAnswers } from '@/db/records';

/** A customer who agrees with everything, having paid this amount. */
export const agreed = (paidPaise: number): CustomerAnswers => ({
  workDone: true,
  amountRight: true,
  paid: true,
  paidPaise,
});

/** A customer who says they never paid. */
export const notPaid: CustomerAnswers = {
  workDone: true,
  amountRight: true,
  paid: false,
  paidPaise: 0,
};
