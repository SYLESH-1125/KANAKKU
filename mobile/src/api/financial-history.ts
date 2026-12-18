import { request } from './client';

export type FinancialRow = {
  id: string;
  kind: 'WORK' | 'EXPENSE' | 'MOVEMENT';
  description: string;
  activity_date: string | null;
  created_at: string;
  source: string;
  income_stream?: string;
  occupation?: string;
  counterparty?: string | null;
  status?: string;
  capture_status?: string;
  version?: number;
  work_value_paise?: number | null;
  received_paise?: number;
  pending_paise?: number | null;
  deductions_paise?: number;
  payment_methods?: string[];
  evidence_count?: number;
  amount_paise?: number;
  category?: string;
  direction?: 'IN' | 'OUT';
};

export type WorkDetail = FinancialRow & {
  payments: { id: string; amount_paise: number; method: string; claim_kind: string;
    status: string; paid_at: string | null; reference: string | null; allocated_paise: number; source?: string }[];
  evidence: { id: string; target_type: string; target_id: string;
    file_name: string; created_at: string }[];
};

export const getFinancialHistory = (token: string) =>
  request<FinancialRow[]>('/stage1/history', { token });

export const getWorkDetail = (token: string, id: string) =>
  request<WorkDetail>(`/stage1/work-events/${encodeURIComponent(id)}/detail`, { token });

export function summarizeFinancialRows(rows: FinancialRow[]) {
  const work = rows.filter((row) => row.kind === 'WORK' && row.status !== 'CANCELLED');
  return {
    workPaise: work.reduce((sum, row) => sum + (row.work_value_paise ?? 0), 0),
    unknownWorkCount: work.filter((row) => row.work_value_paise == null).length,
    receivedPaise: work.reduce((sum, row) => sum + (row.received_paise ?? 0), 0),
    pendingPaise: work.reduce((sum, row) => sum + (row.pending_paise ?? 0), 0),
    unknownPendingCount: work.filter((row) => row.pending_paise == null).length,
    deductionsPaise: work.reduce((sum, row) => sum + (row.deductions_paise ?? 0), 0),
    expensesPaise: rows.filter((row) => row.kind === 'EXPENSE')
      .reduce((sum, row) => sum + (row.amount_paise ?? 0), 0),
  };
}
