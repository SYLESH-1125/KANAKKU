import type { MoneyRecord } from '@/db/records';
import { monthBefore, monthOf, type Day } from '@/utils/dates';

import { isCountedWork } from './months';

export type Part = { paise: number; /** Percent more or less than before. */ change: number | null };
export type MonthSoFar = { income: Part; expenses: Part; left: number; records: number };

/** This month until today, against the same days of last month, so a half month is never "down". */
export function monthSoFar(records: MoneyRecord[], today: Day): MonthSoFar {
  const month = monthOf(today);
  const before = monthBefore(month, 1);
  const until = today.slice(8);
  const here = records.filter((one) => !one.cancelled && monthOf(one.occurredOn) === month);
  const then = records.filter(
    (one) =>
      !one.cancelled && monthOf(one.occurredOn) === before && one.occurredOn.slice(8) <= until
  );
  const spent = ({ category }: MoneyRecord) =>
    category === 'BUSINESS_EXPENSE' || category === 'HOUSEHOLD_EXPENSE';
  const part = (wanted: (record: MoneyRecord) => boolean): Part => {
    const sum = (from: MoneyRecord[]) =>
      from.filter(wanted).reduce((total, record) => total + record.amountPaise, 0);
    const paise = sum(here);
    const earlier = sum(then);
    return { paise, change: earlier > 0 ? Math.round(((paise - earlier) / earlier) * 100) : null };
  };
  const income = part(isCountedWork);
  const expenses = part(spent);
  return { income, expenses, left: income.paise - expenses.paise, records: here.length };
}

/** India's financial year, April to March, that contains a day: its first day and first year. */
export function financialYear(today: Day) {
  const year = Number(today.slice(0, 4)) - (today.slice(5, 7) < '04' ? 1 : 0);
  return { from: `${year}-04-01`, to: `${year + 1}-03-31`, name: `${year}-${String(year + 1).slice(2)}` };
}

export function yearTotals(records: MoneyRecord[], today: Day) {
  const { from, to, name } = financialYear(today);
  const here = records.filter(
    ({ cancelled, occurredOn }) => !cancelled && occurredOn >= from && occurredOn <= to
  );
  const sum = (list: MoneyRecord[]) =>
    list.reduce((total, { amountPaise }) => total + amountPaise, 0);
  const costs = here.filter(({ category }) => category === 'BUSINESS_EXPENSE');
  return {
    name,
    income: sum(here.filter(isCountedWork)),
    costs: sum(costs),
    withBill: costs.filter(({ billFile, receiptFile }) => billFile || receiptFile).length,
    costCount: costs.length,
  };
}
