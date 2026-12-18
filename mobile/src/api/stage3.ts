import { download, request } from './client';

export type Intelligence = {
  schema_version: number;
  period: { start: string; end: string };
  overview: Record<string, number>;
  months: { month: string; work_value_paise: number; received_paise: number; business_expenses_paise: number; record_ids: string[] }[];
  occupations: Record<string, { work_value_paise: number; received_paise: number; pending_paise: number; work_count: number; record_ids: string[] }>;
  collections: { id: string; date: string | null; due_date: string | null; overdue: boolean; pending_paise: number; partial: boolean }[];
  stability: { average_recorded_monthly_paise: number | null; median_recorded_monthly_paise: number | null; coefficient_of_variation: number | null; recorded_month_count: number; seasonality: string };
  readiness: { income_history: number; collection_pending_paise: number; evidence_limitations: string[]; pending_discrepancies: number; household_authorized: boolean;
    indicators?: {name:string;state:string;detail:string;action:string}[] };
  reconciliation: { established_canonical_receipts_paise: number; unresolved_payment_identity_count: number; limitations: string[] };
  missing_information: string[];
  payment_methods?: Record<string, number>;
  occupation_insights?: Record<string, {work_count:number;known_average_work_value_paise:number|null;received_paise:number;pending_paise:number;active_days:number;platform_deductions_paise:number;average_order_value_paise?:number|null;gross_earnings_paise?:number;net_settlement_paise?:number;received_per_active_day_paise?:number|null;fee_months?:number;missing_detail?:string}>;
  seasonality?: { supported: boolean; observations: { explanation: string }[]; explanation: string };
};

export type ReportPreview = { schema_version: number; report_id: string; generated_at: string;
  source_snapshot_version: number; demo_synthetic?: boolean; period: {start:string;end:string};
  sections: {key:string;title:string;rows:string[][]}[]; limitations:string[]; definitions:string[];privacy:string;disclaimer:string };

const query = (start: string, end: string) => `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
export const getIntelligence = (token: string, start: string, end: string) =>
  request<Intelligence>(`/stage3/intelligence${query(start, end)}`, { token });
export const askKanakku = (token: string, question: string, start: string, end: string) =>
  request<{ answer: string; supporting_work_ids: string[]; limitations: string[] }>('/stage3/ask',
    { token, method: 'POST', json: { question, start, end, use_ai: true } });
export const getStage3Report = (token: string, start: string, end: string) =>
  request<{ schema_version: number; snapshot_version: string; report_date: string; intelligence: Intelligence }>(`/stage3/report${query(start, end)}`, { token });
const reportQuery = (start:string,end:string,sections:string[]) => `${query(start,end)}&sections=${encodeURIComponent(sections.join(','))}&include_household=${sections.includes('authorized_household_summary')}`;
export const getReportPreview = (token:string,start:string,end:string,sections:string[]) =>
  request<ReportPreview>(`/stage3/report/preview${reportQuery(start,end,sections)}`,{token});
export const downloadReportPdf = (token:string,start:string,end:string,sections:string[]) =>
  download(`/stage3/report/pdf${reportQuery(start,end,sections)}`,token);
