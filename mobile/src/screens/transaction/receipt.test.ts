import type { Acknowledgement, MoneyRecord } from '@/db/records';
import { en } from '@/i18n/en';

import { receiptHtml } from './receipt';

const record: MoneyRecord = {
  id: 'a',
  publicId: 'KNK-7F3K-Q2XM',
  direction: 'IN',
  currency: 'INR',
  source: 'MANUAL',
  recordedAt: '2026-12-13T10:00:00.000Z',
  version: 1,
  cancelled: false,
  evidenceStatus: 'CUSTOMER_CORROBORATED',
  receiptFile: null,
  receiptReference: null,
  billFile: null,
  confirmMethod: null,
  confirmer: null,
  confirmDevice: null,
  amountPaise: 50000,
  occurredOn: '2026-12-13',
  description: 'Blouse stitching',
  paymentMethod: 'CASH',
  category: 'WORK_INCOME',
  customerName: 'Lakshmi',
  customerPhone: '+919876543210',
};
const signed: Acknowledgement = {
  version: 1,
  method: 'WORKER_PHONE_SIGNATURE',
  outcome: 'AGREED',
  signature: '{"width":300,"height":160,"path":"M1.0 2.0L3.0 4.0"}',
  answeredAt: '2026-12-13T10:05:00.000Z',
  workDone: true,
  amountRight: true,
  paid: true,
  paidPaise: 50000,
  shownPaise: 50000,
  stillCovers: true,
};
const words = {
  t: (key: keyof typeof en) => en[key],
  formatDay: (day: string) => day,
  formatTime: (time: string) => time,
};
const make = (change: Partial<MoneyRecord> = {}, answer: Acknowledgement | undefined = signed) =>
  receiptHtml(
    { record: { ...record, ...change }, acknowledgement: answer, workerName: 'Meena' },
    words
  );

test('shows the record, who recorded it and how the customer answered', () => {
  const html = make();
  for (const text of [
    '₹500',
    'Blouse stitching',
    'Lakshmi',
    'Meena',
    'KNK-7F3K-Q2XM',
    en.proofCustomer,
    'Signed on the worker&#39;s phone',
    'M1.0 2.0L3.0 4.0',
  ]) {
    expect(html).toContain(text);
  }
});

test('never claims the payment was verified, and says so', () => {
  expect(make()).toContain('does not verify that the payment happened');
});

test('leaves out a signature given for details that have since changed', () => {
  const html = make({ evidenceStatus: 'WORKER_DECLARED', amountPaise: 90000 });
  expect(html).toContain(en.proofDeclared);
  expect(html).not.toContain('M1.0 2.0');
  expect(html).not.toContain('Signed on');
});

test('does not print the customer phone number on a paper others may see', () => {
  expect(make()).not.toContain('9876543210');
});

test('typed text and stored signatures cannot add code to the page', () => {
  const html = make(
    { description: '<img src=x onerror=alert(1)>' },
    { ...signed, signature: '{"width":1,"height":1,"path":"\\"/><script>bad()</script>"}' }
  );
  expect(html).not.toContain('<img');
  expect(html).not.toContain('<script>');
});
