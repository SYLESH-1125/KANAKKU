import { request } from './client';

export type AssuranceSummary = {
  work_id: string;
  assurance_score: number | null;
  assessment_coverage: number;
  assessment_status: string;
  contradiction_count?: number;
  missing_evidence_count?: number;
  assessment_pending?: boolean;
};

export type TransactionAssessment = AssuranceSummary & {
  schema_version: 1;
  earned_points: number;
  applicable_points: number;
  formula: string;
  dimensions: { id: string; label: string; earned_points: number; applicable_points: number; score: number | null }[];
  checks: { id: string; label: string; dimension: string; weight: number; earned_points: number;
    status: string; reason: string; evidence_record_ids: string[]; missing: string; action: string }[];
  contradictions: string[];
};

export type AssuranceBatchSummary = {
  dimension_averages: {P:number|null;A:number|null;E:number|null};
  common_missing_checks: {id:string;count:number;work_ids:string[]}[];
  band_note: string;
};

export const getTransactionAssessment = (token: string, workId: string) =>
  request<TransactionAssessment>(`/transaction-assessment/work/${encodeURIComponent(workId)}`, { token });

export async function getTransactionAssessmentSummaries(token: string): Promise<{items:AssuranceSummary[];summary:AssuranceBatchSummary|null;summaryScopeCount:number}> {
  const all: AssuranceSummary[] = [];
  let firstSummary: AssuranceBatchSummary|null = null;
  let summaryScopeCount = 0;
  for (let offset = 0; offset < 10000; offset += 100) {
    const page = await request<{items: AssuranceSummary[]; has_more: boolean;summary:AssuranceBatchSummary}>(
      `/transaction-assessment/work-summaries?limit=100&offset=${offset}`, { token });
    if(offset===0){firstSummary=page.summary;summaryScopeCount=page.items.length}
    all.push(...page.items);
    if (!page.has_more) return {items:all,summary:firstSummary,summaryScopeCount};
  }
  return {items:all,summary:firstSummary,summaryScopeCount};
}
