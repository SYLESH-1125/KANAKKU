import { monthBefore, monthOf, type Day } from '@/utils/dates';
import { editableMoney } from '@/utils/money';

import type { MoneyRecord } from './records';

export const kinds = ['ALL', 'IN', 'OUT', 'CASH', 'UPI', 'BANK', 'RECEIPT'] as const;
export const periods = ['ANY_TIME', 'THIS_MONTH', 'LAST_MONTH'] as const;

export type Filter = {
  search: string;
  kind: (typeof kinds)[number];
  period: (typeof periods)[number];
};

export const noFilter: Filter = { search: '', kind: 'ALL', period: 'ANY_TIME' };

export function filterRecords(records: MoneyRecord[], filter: Filter, today: Day): MoneyRecord[] {
  const words = filter.search.trim().toLocaleLowerCase().replace(/[₹,]/g, '');
  const thisMonth = monthOf(today);
  const month =
    filter.period === 'ANY_TIME'
      ? null
      : filter.period === 'THIS_MONTH'
        ? thisMonth
        : monthBefore(thisMonth, 1);

  return records.filter(
    (record) =>
      (month === null || monthOf(record.occurredOn) === month) &&
      isKind(record, filter.kind) &&
      (words === '' ||
        [record.description, record.customerName, record.publicId, editableMoney(record.amountPaise)]
          .join('\n')
          .toLocaleLowerCase()
          .includes(words))
  );
}

function isKind(record: MoneyRecord, kind: Filter['kind']): boolean {
  if (kind === 'ALL') return true;
  if (kind === 'IN' || kind === 'OUT') return record.direction === kind;
  if (kind === 'RECEIPT') return record.receiptFile !== null;
  return record.paymentMethod === kind;
}
