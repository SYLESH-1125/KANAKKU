import type { MoneyRecord } from '@/db/records';

import { checkRecords } from './checks';
import { financialYear, monthSoFar, yearTotals } from './compare';
import { addRanges, forecast } from './forecast';
import { finishedMonths, type MonthFlow } from './months';
import { scoreRecords } from './score';
import { findTrustWarnings } from './trust';

const TODAY = '2026-12-14';
let next = 0;

const record = (change: Partial<MoneyRecord> = {}): MoneyRecord => ({
  id: `r${++next}`,
  publicId: 'KNK-0000-0000',
  direction: 'IN',
  currency: 'INR',
  source: 'MANUAL',
  recordedAt: '2026-12-01T00:00:00Z',
  version: 1,
  cancelled: false,
  evidenceStatus: 'WORKER_DECLARED',
  receiptFile: null,
  receiptReference: null,
  billFile: null,
  confirmMethod: null,
  confirmer: null,
  confirmDevice: null,
  amountPaise: 100_000,
  occurredOn: '2026-11-10',
  description: 'Blouse',
  paymentMethod: 'CASH',
  category: 'WORK_INCOME',
  customerName: null,
  customerPhone: null,
  ...change,
});

/** Two jobs a month, `each` paise, in the months before December 2026. */
const steadyWork = (months: string[], change: Partial<MoneyRecord> = {}) =>
  months.flatMap((month) => [
    record({ occurredOn: `${month}-05`, ...change }),
    record({ occurredOn: `${month}-20`, ...change }),
  ]);
const autumn = ['2026-09', '2026-10', '2026-11'];

describe('finished months', () => {
  test('leave out this month and keep an empty month in the middle', () => {
    const months = finishedMonths(
      [
        record({ occurredOn: '2026-09-01' }),
        record({ occurredOn: '2026-11-01' }),
        record({ occurredOn: '2026-12-02' }),
      ],
      TODAY
    );
    expect(months.map(({ month, income }) => [month, income])).toEqual([
      ['2026-09', 100_000],
      ['2026-10', 0],
      ['2026-11', 100_000],
    ]);
  });

  test('never count loans, disputed money or records set aside as income', () => {
    const [november] = finishedMonths(
      [
        record({ category: 'LOAN_RECEIVED' }),
        record({ evidenceStatus: 'DISPUTED' }),
        record({ cancelled: true }),
      ],
      TODAY
    );
    expect(november.income).toBe(0);
  });
});

describe('score', () => {
  test('gives a new worker no number, and calls parts missing instead of zero', () => {
    const score = scoreRecords([record()], 100, TODAY);
    expect(score.total).toBeNull();
    expect(score.checked).toBe(5);
    expect(score.lines.filter(({ points }) => points === null)).toHaveLength(7);
  });

  test('a cash worker whose customers agree scores well without any bank record', () => {
    const score = scoreRecords(
      steadyWork(autumn, {
        evidenceStatus: 'CUSTOMER_CORROBORATED',
        confirmMethod: 'CUSTOMER_LINK',
      }),
      100,
      TODAY
    );
    expect(score.checked).toBe(70);
    // 15 regular, 15 steady, 17 of 20 evidence, 15 clean, 5 profile.
    expect(score.total).toBe(Math.round((67 / 70) * 100));
  });

  test("a yes tapped on the worker's own phone counts for less than one from the customer's phone", () => {
    const evidence = (confirmMethod: MoneyRecord['confirmMethod']) =>
      scoreRecords(
        steadyWork(autumn, { evidenceStatus: 'CUSTOMER_CORROBORATED', confirmMethod }),
        100,
        TODAY
      ).lines.find(({ part }) => part === 'evidence')?.points;
    expect(evidence('CUSTOMER_LINK')).toBe(17);
    expect(evidence('WORKER_PHONE_TAP')).toBe(10);
  });

  test('money paid straight back to the same person is not earnings and marks the records', () => {
    const honest = steadyWork(autumn, { customerName: 'Lakshmi' });
    const sentBack = [
      ...honest,
      ...autumn.map((month) =>
        record({
          customerName: 'Ravi',
          occurredOn: `${month}-12`,
          amountPaise: 500_000,
          evidenceStatus: 'DIGITALLY_RECORDED',
        })
      ),
      ...autumn.map((month) =>
        record({
          direction: 'OUT',
          category: 'PERSONAL_TRANSFER',
          customerName: ' ravi ',
          occurredOn: `${month}-14`,
          amountPaise: 500_000,
        })
      ),
    ];
    const part = (records: MoneyRecord[], name: string) =>
      scoreRecords(records, 100, TODAY).lines.find(({ part }) => part === name)?.points;
    expect(part(sentBack, 'steady')).toBe(part(honest, 'steady'));
    expect(part(sentBack, 'evidence')).toBe(part(honest, 'evidence'));
    expect(part(sentBack, 'clean')).toBeLessThan(part(honest, 'clean')!);
  });

  test('the same work without proof scores lower', () => {
    const proven = steadyWork(autumn, { evidenceStatus: 'CUSTOMER_CORROBORATED' });
    const unproven = steadyWork(autumn);
    expect(scoreRecords(unproven, 100, TODAY).total).toBeLessThan(
      scoreRecords(proven, 100, TODAY).total!
    );
  });

  test('not writing down expenses or loans is unknown, never a reward', () => {
    const { lines } = scoreRecords(steadyWork(autumn), 100, TODAY);
    const points = Object.fromEntries(lines.map((line) => [line.part, line.points]));
    expect(points).toMatchObject({ expenses: null, loans: null, left: null });
  });

  test('looks at what is left once expenses are known, and at loans once one is recorded', () => {
    const records = [
      ...steadyWork(autumn),
      ...autumn.map((month) =>
        record({
          direction: 'OUT',
          category: 'HOUSEHOLD_EXPENSE',
          occurredOn: `${month}-25`,
          amountPaise: 150_000,
        })
      ),
      record({ category: 'LOAN_RECEIVED', occurredOn: '2026-10-01', amountPaise: 600_000 }),
    ];
    const { lines, checked } = scoreRecords(records, 100, TODAY);
    const points = Object.fromEntries(lines.map((line) => [line.part, line.points]));
    expect(checked).toBe(100);
    // Spends 75%: half the expense points. A quarter is left of the 30% asked for. Owes 3 months.
    expect(points).toMatchObject({ expenses: 5, left: 8, loans: 5 });
  });

  test('disputes and repeats bring down the clean records part', () => {
    const records = steadyWork(autumn);
    records.push(record({ evidenceStatus: 'DISPUTED', occurredOn: '2026-11-11' }));
    const clean = scoreRecords(records, 100, TODAY).lines.find(({ part }) => part === 'clean');
    expect(clean?.points).toBe(Math.round(15 * (1 - 3 / 7)));
  });
});

describe('forecast', () => {
  const flows = (incomes: number[], expenses = 0): MonthFlow[] =>
    incomes.map((income, n) => {
      const month = new Date(Date.UTC(2026, 11 - incomes.length + n, 1)).toISOString().slice(0, 7);
      return { month, income, expenses, repaid: 0 };
    });

  test('refuses to guess from under three months of income', () => {
    expect(forecast(flows([100_000, 100_000]), TODAY)).toBeNull();
    expect(forecast(flows([100_000, 0, 0, 100_000]), TODAY)).toBeNull();
  });

  test('from three months gives the average with a wide range, starting next month', () => {
    const made = forecast(flows([900_000, 1_000_000, 1_100_000]), TODAY)!;
    expect(made.basis).toBe('AVERAGE');
    expect(made.months[0].month).toBe('2027-01');
    expect(made.months[0].income).toEqual({ low: 700_000, likely: 1_000_000, high: 1_300_000 });
    expect(made.months[0].expenses).toBeNull();
  });

  test('follows a rise from six months, but never past half more than the average', () => {
    const rising = forecast(flows([1, 2, 3, 4, 5, 6].map((n) => n * 1_000_000)), TODAY)!;
    expect(rising.basis).toBe('TREND');
    // Half more than the average of 3,500,000, and no further.
    expect(rising.months[5].income.likely).toBe(5_250_000);
  });

  test('from a year, leans towards the same month last year', () => {
    const year = Array.from({ length: 12 }, () => 1_000_000);
    year[1] = 3_000_000; // January 2026
    const made = forecast(flows(year), TODAY)!;
    expect(made.basis).toBe('SEASON');
    expect(made.months[0].income.likely).toBeGreaterThan(made.months[2].income.likely);
  });

  test('never falls below nothing, and adds months up', () => {
    const made = forecast(flows([5_000_000, 100_000, 100_000]), TODAY)!;
    expect(made.months[0].income.low).toBe(0);
    const three = addRanges(made.months.slice(0, 3).map(({ income }) => income));
    expect(three.likely).toBe(3 * made.months[0].income.likely);
  });
});

describe('checks', () => {
  test('find possible repeats, but not two payments with different bank references', () => {
    const same = [record(), record()];
    const different = [
      record({ occurredOn: '2026-11-11', receiptReference: '1' }),
      record({ occurredOn: '2026-11-11', receiptReference: '2' }),
    ];
    const { repeats, unproven } = checkRecords([...same, ...different]);
    expect(repeats).toHaveLength(1);
    expect(repeats[0].map(({ id }) => id)).toEqual(same.map(({ id }) => id));
    expect(unproven).toHaveLength(4);
  });
});

describe('comparing', () => {
  test('this month is measured against the same days of last month', () => {
    const { income, expenses, left } = monthSoFar(
      [
        record({ occurredOn: '2026-12-10', amountPaise: 150_000 }),
        record({ occurredOn: '2026-11-10', amountPaise: 100_000 }),
        // After the 14th, so it is not part of the comparison.
        record({ occurredOn: '2026-11-28', amountPaise: 900_000 }),
      ],
      TODAY
    );
    expect(income).toEqual({ paise: 150_000, change: 50 });
    expect(expenses).toEqual({ paise: 0, change: null });
    expect(left).toBe(150_000);
  });

  test('the financial year turns over in April', () => {
    expect(financialYear('2027-03-31').name).toBe('2026-27');
    expect(financialYear('2027-04-01').name).toBe('2027-28');
    const { income, costCount, withBill } = yearTotals(
      [
        record({ occurredOn: '2026-03-31' }),
        record({ occurredOn: '2026-04-01' }),
        record({ direction: 'OUT', category: 'BUSINESS_EXPENSE', billFile: 'a.jpg' }),
        record({ direction: 'OUT', category: 'BUSINESS_EXPENSE' }),
      ],
      TODAY
    );
    expect([income, costCount, withBill]).toEqual([100_000, 2, 1]);
  });
});

describe('trust warnings', () => {
  test('finds income whose money went back to the same person within a week', () => {
    const income = record({
      customerName: 'Ravi K',
      occurredOn: '2026-11-10',
      amountPaise: 500_000,
    });
    const back = (occurredOn: string, amountPaise = 500_000, customerName = 'ravi k.') =>
      record({
        direction: 'OUT',
        category: 'PERSONAL_TRANSFER',
        customerName,
        occurredOn,
        amountPaise,
      });
    expect(findTrustWarnings([income, back('2026-11-15')]).returned).toEqual([income]);
    expect(findTrustWarnings([income, back('2026-11-08')]).returned).toEqual([income]);
    expect(findTrustWarnings([income, back('2026-11-25')]).returned).toEqual([]);
    expect(findTrustWarnings([income, back('2026-11-15', 100_000)]).returned).toEqual([]);
    expect(findTrustWarnings([income, back('2026-11-15', 500_000, 'Meena')]).returned).toEqual([]);
  });

  test('one payment back explains only one income', () => {
    const one = record({ customerName: 'Ravi', occurredOn: '2026-11-10' });
    const two = record({ customerName: 'Ravi', occurredOn: '2026-11-11' });
    const back = record({ direction: 'OUT', customerName: 'Ravi', occurredOn: '2026-11-12' });
    expect(findTrustWarnings([one, two, back]).returned).toHaveLength(1);
  });

  test('one number or phone answering for different customers makes those answers doubtful', () => {
    const answered = (customerName: string, confirmer: string, confirmDevice: string) =>
      record({
        customerName,
        confirmer,
        confirmDevice,
        evidenceStatus: 'CUSTOMER_CORROBORATED',
        confirmMethod: 'CUSTOMER_LINK',
      });
    const regular = [answered('Lakshmi', 'a', 'x'), answered('Lakshmi', 'a', 'x')];
    expect(findTrustWarnings(regular).sharedConfirmer).toEqual([]);
    const friend = [answered('Lakshmi', 'a', 'x'), answered('Meena', 'b', 'x')];
    expect(findTrustWarnings(friend).sharedConfirmer).toEqual(friend);
    const doubtful = scoreRecords(
      steadyWork(autumn, {
        evidenceStatus: 'CUSTOMER_CORROBORATED',
        confirmMethod: 'CUSTOMER_LINK',
        confirmer: 'same',
      }).map((one, n) => ({ ...one, customerName: `Customer ${n}` })),
      100,
      TODAY
    ).lines.find(({ part }) => part === 'evidence');
    expect(doubtful?.points).toBe(4);
  });

  test('names the person who paid more than half the work income', () => {
    const records = [
      ...Array.from({ length: 4 }, () => record({ customerName: 'Shop A' })),
      record({ customerName: 'Meena' }),
    ];
    expect(findTrustWarnings(records).mainPayer).toEqual({ name: 'Shop A', share: 0.8 });
    expect(findTrustWarnings(records.slice(0, 4)).mainPayer).toBeNull();
    const spread = ['A', 'B', 'C', 'D', 'E'].map((customerName) => record({ customerName }));
    expect(findTrustWarnings(spread).mainPayer).toBeNull();
  });

  test('money marked as work from a family member is not earnings', () => {
    const family = [{ id: 'f1', name: 'Sylesh', phone: '+919876543210' }];
    const fromBrother = record({ customerName: 'SYLESH PAVENDAN', amountPaise: 800_000 });
    const byNumber = record({ customerName: 'S P', customerPhone: '98765 43210' });
    const customer = record({ customerName: 'Meena' });
    const others = [fromBrother, byNumber, customer];
    expect(findTrustWarnings(others, family).family).toEqual([fromBrother, byNumber]);
    expect(findTrustWarnings(others).family).toEqual([]);

    const work = steadyWork(autumn);
    const withBrother = [...work, ...steadyWork(autumn, { customerName: 'Sylesh' })];
    const income = (records: MoneyRecord[], relatives = family) =>
      scoreRecords(records, 100, TODAY, relatives).lines;
    expect(income(withBrother)).toEqual(income(work));
    expect(income(withBrother, [])).not.toEqual(income(work));
  });
});
