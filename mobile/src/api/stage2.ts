import * as Crypto from 'expo-crypto';

import { request } from './client';

export type InboxAction = {
  id: string;
  source_stage: string;
  related_type: string;
  related_id: string;
  work_event_id: string | null;
  target_claim_version?: number | null;
  related_version: number;
  action_type: string;
  reason_code: string;
  explanation: string;
  resolutions: string[];
  status: string;
  created_at: string;
};

export type InboxChoice = 'KEEP_DECLARATION' | 'ADD_EVIDENCE' | 'PROPOSE_CORRECTION' | 'REQUEST_HELP';

export type GraphWork = {
  work_event_id: string;
  occupation: string | null;
  work_date: string | null;
  work_value_paise: number | null;
  reported_received_paise: number | null;
  outstanding_paise: number | null;
  assessment_status: string | null;
  aggregate_version: number;
};

export type TrustGraphNode = {
  id: string;
  type: string;
  label: string;
  detail: string | null;
  status: string | null;
};

export type TrustGraphEdge = {
  from_id: string;
  relationship: string;
  to_id: string;
  status: string | null;
  explanation: string | null;
};

export type TrustGraph = {
  schema_version: number;
  work_event_id: string;
  aggregate_version: number;
  assessment_status: string;
  nodes: TrustGraphNode[];
  edges: TrustGraphEdge[];
  activity?: { at: string; kind: string; record_id: string; detail: string }[];
  limitations: string[];
};

export type ReconciledFinancialProfile = {
  schema_version: number;
  worker_id: string;
  access_scope: 'WORKER_SELF_ONLY';
  reporting_period: { start: string; end: string } | null;
  generated_at: string;
  work_event_count: number;
  work_value_paise: number | null;
  work_value_known_paise: number;
  work_value_unknown_count: number;
  reported_received_paise: number;
  unique_received_claims_paise: number;
  unique_received_claim_count: number;
  established_canonical_receipts_paise: number;
  established_canonical_payment_count: number;
  unresolved_payment_identity_count: number;
  unresolved_reported_claims_paise: number;
  payment_identities: { id: string; status: string; amount_paise: number | null; matching_basis: string;
    payment_claim_ids: string[]; observation_count: number }[];
  platform_gross_earnings_paise: number;
  platform_deductions_paise: number;
  platform_net_settlement_paise: number;
  outstanding_paise: number | null;
  outstanding_known_paise: number;
  outstanding_unknown_count: number;
  limited_support_paise: number;
  declared_only_paise: number;
  expenses_all_time_paise: number;
  household_assessment: {
    household_id: string;
    profile_version: number;
    consent_status: string;
    assessment_period_start: string | null;
    assessment_period_end: string | null;
    annual_income_status: string | null;
    annual_income_paise: number | null;
    monthly_income_denominator_paise: number | null;
    monthly_existing_repayment_paise: number | null;
    monthly_proposed_repayment_paise: number | null;
    repayment_policy_result: string | null;
    decision: string | null;
    source: string;
  } | null;
  findings: { work_event_id: string; reason_code: string; category: string; explanation: string }[];
  limitations: string[];
};

export const getStage2Inbox = (token: string) =>
  request<InboxAction[]>('/stage2/inbox', { token });

export const getTrustGraphWork = (token: string) => request<GraphWork[]>('/stage2/graph', { token });

export const getTrustGraph = (token: string, workId: string) =>
  request<TrustGraph>(`/stage2/graph/${workId}`, { token });

export const getWorkerTrustGraph = (token: string) => request<TrustGraph>('/stage2/graph/worker', { token });
export const getHouseholdTrustGraph = (token: string) => request<TrustGraph>('/stage2/graph/household', { token });

export const rejectPaymentMatch = (token: string, identityId: string, observationId: string, note: string) =>
  request<{ status: 'REJECTED'; idempotent: boolean }>(`/stage2/payment-matches/${identityId}/reject`, {
    token, method: 'POST', json: { observationId, note },
  });

export const getReconciledFinancialProfile = (token: string) =>
  request<ReconciledFinancialProfile>('/stage2/financial-profile', { token });

export const respondToInboxAction = (
  token: string,
  action: InboxAction,
  choice: InboxChoice,
  note?: string
) =>
  request<{ action_id: string; status: string; claim_changed: boolean }>(
    `/stage2/inbox/${action.id}/responses`,
    {
      method: 'POST',
      token,
      json: {
        clientRequestId: Crypto.randomUUID(),
        relatedVersion: action.related_version,
        choice,
        note,
      },
    }
  );
