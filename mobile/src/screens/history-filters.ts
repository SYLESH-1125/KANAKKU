import type { FinancialRow } from '@/api/financial-history';

export type Period = 'all' | 'today' | '7' | '30' | 'month' | 'previous' | 'custom';
const day = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export function validDateRange(start: string, end: string): boolean {
  const valid = (value: string) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  return valid(start) && valid(end) && (!start || !end || start <= end);
}
export function periodBounds(period: Period, now = new Date()): [string, string] {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  if (period === 'all' || period === 'custom') return ['', ''];
  if (period === '7' || period === '30') start.setDate(start.getDate() - Number(period) + 1);
  if (period === 'month') start.setDate(1);
  if (period === 'previous') { start.setDate(1); start.setMonth(start.getMonth() - 1); end.setDate(0); }
  return [day(start), day(end)];
}
export function inDateRange(row: FinancialRow, start: string, end: string): boolean {
  const date = (row.activity_date ?? row.created_at).slice(0, 10);
  return (!start || date >= start) && (!end || date <= end);
}
export function compareHistory(a: FinancialRow, b: FinancialRow, sort: string): number {
  const date = (row: FinancialRow) => row.activity_date ?? row.created_at;
  const difference = sort === 'received' ? (b.received_paise ?? b.amount_paise ?? 0) - (a.received_paise ?? a.amount_paise ?? 0)
    : sort === 'pending' ? (b.pending_paise ?? 0) - (a.pending_paise ?? 0)
    : sort === 'work' ? (b.work_value_paise ?? 0) - (a.work_value_paise ?? 0)
    : sort === 'oldest' ? date(a).localeCompare(date(b)) : date(b).localeCompare(date(a));
  return difference || a.id.localeCompare(b.id);
}
