/** A calendar day as the worker sees it, "2026-12-13". It has no time or time zone. */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function toDay(date: Date): Day {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromDay(day: Day): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

export function isDay(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && toDay(fromDay(text)) === text;
}

export function daysBefore(day: Day, count: number): Day {
  const date = fromDay(day);
  date.setDate(date.getDate() - count);
  return toDay(date);
}

/** Whole days from one day to another: negative when the second is earlier. */
export function daysBetween(from: Day, to: Day): number {
  const [a, b] = [from, to].map((day) => {
    const [year, month, date] = day.split('-').map(Number);
    return Date.UTC(year, month - 1, date);
  });
  return Math.round((b - a) / 86_400_000);
}

/** A calendar month, "2026-12". */
export type Month = string;

export const monthOf = (day: Day): Month => day.slice(0, 7);

export function monthBefore(month: Month, count: number): Month {
  const first = fromDay(`${month}-01`);
  return monthOf(toDay(new Date(first.getFullYear(), first.getMonth() - count, 1)));
}
