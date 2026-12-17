import type { MoneyRecord } from '@/db/records';
import { monthBefore, monthOf, type Day, type Month } from '@/utils/dates';

export type MonthFlow = {
  month: Month;
  /** Earned from work, without disputed money. */
  income: number;
  /** Spent on work and home. */
  expenses: number;
  /** Paid back on loans. */
  repaid: number;
};

export const isCountedWork = (record: MoneyRecord) =>
  record.category === 'WORK_INCOME' && !record.cancelled && record.evidenceStatus !== 'DISPUTED';

const isExpense = (record: MoneyRecord) =>
  record.category === 'BUSINESS_EXPENSE' || record.category === 'HOUSEHOLD_EXPENSE';

/**
 * The finished months, oldest first and at most 12, from the first record on. This month is left
 * out because it is not over, and months with nothing in them stay in: they are part of the story.
 */
export function finishedMonths(records: MoneyRecord[], today: Day): MonthFlow[] {
  const counted = records.filter((record) => !record.cancelled);
  const now = monthOf(today);
  const first = counted.map((record) => monthOf(record.occurredOn)).sort()[0];
  if (!first) return [];
  const months: MonthFlow[] = [];
  for (let back = 12; back >= 1; back--) {
    const month = monthBefore(now, back);
    if (month < first) continue;
    const here = counted.filter((record) => monthOf(record.occurredOn) === month);
    const sum = (wanted: (record: MoneyRecord) => boolean) =>
      here.filter(wanted).reduce((total, record) => total + record.amountPaise, 0);
    months.push({
      month,
      income: sum(isCountedWork),
      expenses: sum(isExpense),
      repaid: sum((record) => record.category === 'LOAN_REPAYMENT'),
    });
  }
  return months;
}

export const mean = (values: number[]) =>
  values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;

export function spread(values: number[]): number {
  const middle = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - middle) ** 2)));
}
