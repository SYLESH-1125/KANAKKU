import { request } from './client';
import type { ReportPreview } from './stage3';

const dates = (start: string, end: string, sections: string[]) =>
  `start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}&sections=${encodeURIComponent(sections.join(','))}`;

export const passportPreview = (token: string, start: string, end: string, sections: string[]) =>
  request<ReportPreview>(`/stage4/passport/preview?${dates(start, end, sections)}`, { token });

export type Grant = { id: string; recipient: string; purpose: string; sections: string[]; start: string; end: string; created_at: string; expires_at: string; revoked_at?: string | null; access_count?: number };
export type CreatedGrant = { id: string; token?: string; url: string; access_url?: string; expires_at: string; snapshot?: unknown };

export const createGrant = (token: string, body: { recipient: string; purpose: string; sections: string[]; start: string; end: string; expires_in_hours: number; consent: true }) =>
  request<CreatedGrant>('/stage4/grants', { token, method: 'POST', json: body });
export const listGrants = (token: string) => request<Grant[]>('/stage4/grants', { token });
export const revokeGrant = (token: string, id: string) =>
  request<unknown>(`/stage4/grants/${encodeURIComponent(id)}/revoke`, { token, method: 'POST' });

export type Clarification = { id: string; grant_id: string; question: string; response?: string | null; declined_at?: string | null; created_at: string };
export const listClarifications = (token: string) => request<Clarification[]>('/stage4/clarifications', { token });
export const respondClarification = (token: string, id: string, response: string, decline = false) =>
  request<unknown>(`/stage4/clarifications/${encodeURIComponent(id)}/respond`, { token, method: 'POST', json: { response, decline } });

export type Opportunity = { id: string; name: string; category: string; description: string; status: string; why: string[]; requirements_supported: string[]; information_needed: string[]; known_mismatches: string[]; documents: string[]; source: string; source_note: string };
export type Preparation = { opportunity_id: string; saved: boolean; documents_ready: string[]; passport_prepared: boolean; official_route_opened: boolean; worker_reported_submission: boolean; worker_reported_follow_up: boolean; status_source: string };
export const getOpportunities = (token: string, age?: string, state?: string) => request<Opportunity[]>(`/stage4/opportunities?${age ? `age=${encodeURIComponent(age)}&` : ''}${state ? `state=${encodeURIComponent(state)}` : ''}`, { token });
export const getPreparations = (token: string) => request<Preparation[]>('/stage4/preparations', { token });
export const putPreparation = (token: string, id: string, body: Omit<Preparation, 'opportunity_id' | 'status_source'>) => request<Preparation>(`/stage4/preparations/${encodeURIComponent(id)}`, { token, method: 'PUT', json: body });
export type LoanIllustration = { monthly_repayment_paise: number; total_repayment_paise: number; total_interest_paise: number; recorded_average_monthly_receipts_paise: number | null; illustrative_monthly_business_expenses_paise: number | null; existing_obligations_paise: number | null; illustrative_residual_cash_flow_paise: number | null; recorded_months: number; missing_information: string[]; disclaimer: string };
export type SavingsIllustration = { monthly_contribution_paise: number; recorded_average_monthly_receipts_paise: number | null; share_of_recorded_monthly_receipts: string | null; irregular_income_tip: string; assumptions: string[] };
export const illustrateLoan = (token: string, body: { amount_paise: number; annual_rate_percent: number; months: number; existing_monthly_obligations_paise: number | null }) => request<LoanIllustration>('/stage4/loan/illustration', { token, method: 'POST', json: body });
export const illustrateSavings = (token: string, body: { target_paise: number; months: number; already_saved_paise: number }) => request<SavingsIllustration>('/stage4/savings/illustration', { token, method: 'POST', json: body });
