import { findSeasons } from './seasons';

const month = (month: string, income: number) => ({ month, income }) as never;

test('needs three finished months', () => {
  expect(findSeasons([month('2026-10', 100), month('2026-11', 100)])).toBeNull();
});

test('names busy and slow months, and says the year is not full', () => {
  const seasons = findSeasons([month('2026-09', 100), month('2026-10', 160), month('2026-11', 40), month('2026-12', 100)]);
  expect(seasons?.busy).toEqual(['2026-10']);
  expect(seasons?.slow).toEqual(['2026-11']);
  expect(seasons?.fullYear).toBe(false);
});
