import { monthBefore, monthOf, type Day, type Month } from '@/utils/dates';

import { mean, spread, type MonthFlow } from './months';

export type Range = { low: number; likely: number; high: number };

export type Forecast = {
  /** AVERAGE from 3 months, TREND from 6, SEASON from 12: the rules are in docs/ARCHITECTURE.md. */
  basis: 'AVERAGE' | 'TREND' | 'SEASON';
  history: number;
  /** Null for expenses when too few months have any written down. */
  months: { month: Month; income: Range; expenses: Range | null }[];
};

export const FORECAST_MONTHS = 6;

/**
 * An estimate for the months after this one, or null when there is too little to go on. It is only
 * ever shown as a range, and is never saved as a record.
 */
export function forecast(flows: MonthFlow[], today: Day): Forecast | null {
  const incomes = flows.map(({ income }) => income);
  if (flows.length < 3 || incomes.filter((income) => income > 0).length < 3) return null;
  const costs = flows.map(({ expenses, repaid }) => expenses + repaid);
  const knowsCosts = costs.filter((cost) => cost > 0).length >= 3;
  const basis = flows.length >= 12 ? 'SEASON' : flows.length >= 6 ? 'TREND' : 'AVERAGE';
  const now = monthOf(today);

  return {
    basis,
    history: flows.length,
    months: Array.from({ length: FORECAST_MONTHS }, (_, n) => {
      const month = monthBefore(now, -(n + 1));
      // Counting on from the last finished month: this month sits between the two.
      const ahead = n + 2;
      const sameMonth = flows.findIndex((flow) => flow.month.slice(5) === month.slice(5));
      const estimate = (values: number[]) =>
        range(values, basis, ahead, basis === 'SEASON' ? values[sameMonth] : undefined);
      return {
        month,
        income: estimate(incomes),
        expenses: knowsCosts ? estimate(costs) : null,
      };
    }),
  };
}

function range(
  values: number[],
  basis: Forecast['basis'],
  ahead: number,
  lastYear: number | undefined
): Range {
  const middle = mean(values);
  let likely = middle;
  let doubt = Math.max(spread(values), middle * 0.3);
  if (basis !== 'AVERAGE') {
    const { slope, left } = line(values);
    // A line runs on for ever and work does not, so it may move the average by half at most.
    const moved = slope * ((values.length - 1) / 2 + ahead);
    likely = middle + Math.min(middle / 2, Math.max(-middle / 2, moved));
    doubt = Math.max(1.28 * left, middle * 0.15);
  }
  // One earlier year is a hint, not a pattern, so it gets half a say.
  if (lastYear !== undefined) likely = (likely + lastYear) / 2;
  return {
    low: round(Math.max(0, likely - doubt)),
    likely: round(likely),
    high: round(likely + doubt),
  };
}

/** The straight line closest to the values, and the typical distance from it. */
function line(values: number[]) {
  const centre = (values.length - 1) / 2;
  const middle = mean(values);
  const across = values.reduce((total, _, x) => total + (x - centre) ** 2, 0);
  const slope = values.reduce((total, y, x) => total + (x - centre) * (y - middle), 0) / across;
  const left = spread(values.map((y, x) => y - (middle + slope * (x - centre))));
  return { slope, left };
}

/** To whole hundreds of rupees. More detail would claim to know more than it does. */
const round = (paise: number) => Math.round(paise / 10_000) * 10_000;

export const addRanges = (ranges: Range[]): Range =>
  ranges.reduce(
    (total, one) => ({
      low: total.low + one.low,
      likely: total.likely + one.likely,
      high: total.high + one.high,
    }),
    { low: 0, likely: 0, high: 0 }
  );
