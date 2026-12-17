import type { MoneyRecord } from '@/db/records';
import { en } from '@/i18n/en';
import type { MessageKey } from '@/i18n/messages';
import { scoreRecords } from '@/money-facts/score';
import { emptyProfile } from '@/profile/profile';

import { makeReport, reportHtml } from './report';

const TODAY = '2026-12-14';
let next = 0;
const record = (change: Partial<MoneyRecord>): MoneyRecord => ({
  id: `r${++next}`,
  publicId: 'KNK-0000-0000',
  direction: 'IN',
  currency: 'INR',
  source: 'RECEIPT',
  recordedAt: '2026-12-01T00:00:00Z',
  version: 1,
  cancelled: false,
  evidenceStatus: 'DIGITALLY_RECORDED',
  receiptFile: null,
  receiptReference: null,
  billFile: null,
  confirmMethod: null,
  confirmer: null,
  confirmDevice: null,
  amountPaise: 500_000,
  occurredOn: '2026-11-10',
  description: 'Blouse',
  paymentMethod: 'UPI',
  category: 'WORK_INCOME',
  customerName: 'Ravi',
  customerPhone: null,
  ...change,
});

const words = {
  t: (key: MessageKey) => en[key],
  formatDay: (day: string) => day,
  formatMonth: (month: string) => month,
};

test('money sent straight back is not income, and the reader is told so', () => {
  const records = [
    record({}),
    record({ direction: 'OUT', category: 'PERSONAL_TRANSFER', occurredOn: '2026-11-12' }),
    record({ customerName: 'Meena', amountPaise: 100_000, occurredOn: '2026-11-20' }),
  ];
  const facts = { records, score: scoreRecords(records, 100, TODAY), today: TODAY };
  const parts = ['partIncome', 'partProof'] as const;
  const report = makeReport(
    facts,
    emptyProfile,
    { parts: [...parts], months: 3, recipient: '' },
    words
  );

  const income = Object.fromEntries(report.sections[0].rows);
  expect(income[en.reportTotal]).toBe('₹1,000');
  expect(report.warnings).toEqual([
    'Payments sent back to the same person within a week: 1. They are not counted as earnings.',
  ]);
  expect(reportHtml(report, words)).toContain(en.trustTitle);
});

test('money from the family is not income, and the reader is told so', () => {
  const family = [{ id: 'f1', name: 'Ravi', phone: '' }];
  const records = [
    record({}),
    record({ customerName: 'Meena', amountPaise: 100_000, occurredOn: '2026-11-20' }),
  ];
  const facts = {
    records,
    family,
    score: scoreRecords(records, 100, TODAY, family),
    today: TODAY,
  };
  const report = makeReport(
    facts,
    emptyProfile,
    { parts: ['partIncome'], months: 3, recipient: '' },
    words
  );
  expect(Object.fromEntries(report.sections[0].rows)[en.reportTotal]).toBe('₹1,000');
  expect(report.warnings).toEqual([
    "Payments with the worker's family marked as work income: 1. They are not counted as earnings.",
  ]);
});

test('a report with nothing doubtful says so', () => {
  const records = [record({ customerName: 'Meena' })];
  const facts = { records, score: scoreRecords(records, 100, TODAY), today: TODAY };
  const report = makeReport(
    facts,
    emptyProfile,
    { parts: ['partIncome'], months: 3, recipient: '' },
    words
  );
  expect(report.warnings).toEqual([]);
  expect(reportHtml(report, words)).toContain(en.trustNone);
});
