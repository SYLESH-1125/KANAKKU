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
