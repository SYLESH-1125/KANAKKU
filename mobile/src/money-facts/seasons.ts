import { mean, type MonthFlow } from './months';

export type SeasonMonth = {
  month: string;
  income: number;
  /** Compared with the worker's usual month: 35 is 35% more, -20 is 20% less. */
  change: number;
};

export type Seasons = {
  months: SeasonMonth[];
  busy: string[];
  slow: string[];
  /** Below a full year a busy month may only be luck. */
  fullYear: boolean;
};

/** A month this far from the usual one stands out. */
const STANDS_OUT = 20;
export const SEASON_MONTHS_NEEDED = 3;

/** Busy and slow months among the finished ones, or null while there are too few to compare. */
export function findSeasons(flows: MonthFlow[]): Seasons | null {
  const usual = mean(flows.map(({ income }) => income));
  if (flows.length < SEASON_MONTHS_NEEDED || usual === 0) return null;
  const months = flows.map(({ month, income }) => ({
    month,
    income,
    change: Math.round(((income - usual) / usual) * 100),
  }));
  return {
    months,
    busy: months.filter(({ change }) => change >= STANDS_OUT).map(({ month }) => month),
    slow: months.filter(({ change }) => change <= -STANDS_OUT).map(({ month }) => month),
    fullYear: flows.length >= 12,
  };
}
