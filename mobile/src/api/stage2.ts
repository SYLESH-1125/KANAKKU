import * as Crypto from 'expo-crypto';

import { request } from './client';

export type InboxAction = {
  id: string;
  source_stage: string;
  related_type: string;
  related_id: string;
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
  limitations: string[];
};

export const getStage2Inbox = (token: string) =>
  request<InboxAction[]>('/stage2/inbox', { token });

export const getTrustGraphWork = (token: string) => request<GraphWork[]>('/stage2/graph', { token });

export const getTrustGraph = (token: string, workId: string) =>
  request<TrustGraph>(`/stage2/graph/${workId}`, { token });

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
