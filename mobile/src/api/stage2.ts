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

export const getStage2Inbox = (token: string) =>
  request<InboxAction[]>('/stage2/inbox', { token });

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
