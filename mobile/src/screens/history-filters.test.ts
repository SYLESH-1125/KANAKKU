import type { FinancialRow } from '@/api/financial-history';
import { compareHistory, inDateRange, periodBounds, validDateRange } from './history-filters';
const row = (id: string, date: string): FinancialRow => ({ id, kind: 'WORK', description: 'Work', activity_date: date, created_at: date, source: 'MANUAL', received_paise: 40000 });
test('invalid dates and reversed custom ranges are rejected', () => {
  expect(validDateRange('2026-02-30', '')).toBe(false);
  expect(validDateRange('2026-02-01', '2026-01-01')).toBe(false);
  expect(validDateRange('2026-02-01', '2026-02-01')).toBe(true);
});
test('rolling periods include today and cross year boundaries', () => {
  expect(periodBounds('7', new Date(2026, 0, 3))).toEqual(['2025-12-28', '2026-01-03']);
  expect(periodBounds('previous', new Date(2026, 0, 3))).toEqual(['2025-12-01', '2025-12-31']);
  expect(periodBounds('month', new Date(2026, 0, 3))).toEqual(['2026-01-01', '2026-01-03']);
});
test('custom date boundaries are inclusive and equal amounts retain separate records', () => {
  expect(inDateRange(row('a', '2026-01-01'), '2026-01-01', '2026-01-02')).toBe(true);
  expect(inDateRange(row('b', '2026-01-02'), '2026-01-01', '2026-01-02')).toBe(true);
  expect(inDateRange(row('c', '2026-01-03'), '2026-01-01', '2026-01-02')).toBe(false);
  expect([row('b', '2026-01-01'), row('a', '2026-01-01')].sort((a, b) => compareHistory(a, b, 'received')).map((item) => item.id)).toEqual(['a', 'b']);
});
