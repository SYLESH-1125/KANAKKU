import { summarizeFinancialRows, type FinancialRow } from './financial-history';

const base = { activity_date: '2026-12-18', created_at: '2026-12-18T12:00:00Z', source: 'MANUAL' };

test('work, platform deduction and nonincome movement have separate totals', () => {
  const rows: FinancialRow[] = [
    { ...base, id: 'work', kind: 'WORK', description: 'Platform delivery', status: 'COMPLETED',
      work_value_paise: 500000, received_paise: 470000, pending_paise: 0, deductions_paise: 30000 },
    { ...base, id: 'petrol', kind: 'EXPENSE', description: 'Fuel', amount_paise: 60000 },
    { ...base, id: 'deposit', kind: 'MOVEMENT', description: 'Cash deposit',
      amount_paise: 120000, direction: 'IN', category: 'CASH_DEPOSIT' },
  ];
  expect(summarizeFinancialRows(rows)).toEqual({
    workPaise: 500000, unknownWorkCount: 0, receivedPaise: 470000,
    pendingPaise: 0, unknownPendingCount: 0, deductionsPaise: 30000, expensesPaise: 60000,
  });
});

test('unknown work and due remain explicitly unknown', () => {
  expect(summarizeFinancialRows([{ ...base, id: 'work', kind: 'WORK', description: 'Unknown amount',
    work_value_paise: null, received_paise: 0, pending_paise: null }])).toMatchObject({
    unknownWorkCount: 1, unknownPendingCount: 1,
  });
});
