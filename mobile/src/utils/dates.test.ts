import { daysBefore, isDay, toDay, monthBefore } from './dates';

test('uses the local calendar day, not the UTC one', () => {
  expect(toDay(new Date(2026, 11, 13, 0, 5))).toBe('2026-12-13');
  expect(toDay(new Date(2026, 11, 13, 23, 55))).toBe('2026-12-13');
});

test('steps back across months and years', () => {
  expect(daysBefore('2027-01-01', 1)).toBe('2026-12-31');
});

test.each(['2026-02-30', '2026-13-01', '13/12/2026', ''])('refuses %s', (text) => {
  expect(isDay(text)).toBe(false);
});

test('earlier months cross the new year', () => {
  expect(monthBefore('2026-12', 0)).toBe('2026-12');
  expect(monthBefore('2026-01', 1)).toBe('2025-12');
  expect(monthBefore('2026-03', 14)).toBe('2025-01');
});
