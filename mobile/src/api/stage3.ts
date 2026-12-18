import { request } from './client';

export type Intelligence = {
  schema_version: number;
  period: { start: string; end: string };
  overview: Record<string, number>;
  months: { month: string; work_value_paise: number; received_paise: number; business_expenses_paise: number; record_ids: string[] }[];
  occupations: Record<string, { work_value_paise: number; received_paise: number; pending_paise: number; work_count: number; record_ids: string[] }>;
  collections: { id: string; date: string | null; due_date: string | null; overdue: boolean; pending_paise: number; partial: boolean }[];
  stability: { average_recorded_monthly_paise: number | null; median_recorded_monthly_paise: number | null; coefficient_of_variation: number | null; recorded_month_count: number; seasonality: string };
  readiness: { income_history: number; collection_pending_paise: number; evidence_limitations: string[]; pending_discrepancies: number; household_authorized: boolean };
  reconciliation: { established_canonical_receipts_paise: number; unresolved_payment_identity_count: number; limitations: string[] };
  missing_information: string[];
};

const query = (start: string, end: string) => `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
export const getIntelligence = (token: string, start: string, end: string) =>
  request<Intelligence>(`/stage3/intelligence${query(start, end)}`, { token });
export const askKanakku = (token: string, question: string, start: string, end: string) =>
  request<{ answer: string; supporting_work_ids: string[]; limitations: string[] }>('/stage3/ask',
    { token, method: 'POST', json: { question, start, end } });
export const getStage3Report = (token: string, start: string, end: string) =>
  request<{ schema_version: number; snapshot_version: string; report_date: string; intelligence: Intelligence }>(`/stage3/report${query(start, end)}`, { token });
