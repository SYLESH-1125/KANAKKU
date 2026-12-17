import { request } from './client';
import { apiBaseUrl } from './base-url';

export type OccupationTemplate = {
  code: string;
  version: number;
  label: string;
  services: { code: string; label: string; aliases: string[] }[];
};

export type IncomeStream = {
  id: string;
  occupationCode: string;
  occupationVersion: number;
  label: string;
  createdAt: string;
};

export type WorkerService = {
  id: string;
  incomeStreamId: string;
  label: string;
  aliases: string[];
  defaultRatePaise: number | null;
};

export type WorkCapture = {
  envelope: {
    clientRequestId: string;
    sourceType: 'MANUAL' | 'VOICE' | 'OCR' | 'MESSAGE' | 'CSV' | 'ORGANIZATION' | 'UNKNOWN';
    capturedAt: string;
    language?: 'ta' | 'hi' | 'en';
    contentText?: string;
    unresolvedFields?: string[];
  };
  incomeStreamId: string;
  workEventId: string;
  counterparty?: { displayName?: string };
  workDate?: string;
  dueDate?: string;
  completionStatus: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'UNKNOWN';
  lineItems: {
    id: string;
    serviceId?: string;
    serviceLabel: string;
    quantity?: number;
    unit?: string;
    agreedAmountPaise: number | null;
    fieldOrigin: 'EXPLICIT' | 'EXTRACTED' | 'DEFAULTED' | 'DERIVED';
  }[];
  payments: {
    id: string;
    amountPaise: number;
    paymentMethod: 'CASH' | 'UPI' | 'BANK' | 'PLATFORM' | 'OTHER' | 'UNKNOWN';
    claimKind: 'RECEIPT' | 'ADVANCE' | 'PLATFORM_GROSS' | 'INCENTIVE' | 'DEDUCTION' | 'REFUND' | 'OTHER';
    financialClass: 'WORK_INCOME';
    reportedStatus: 'REPORTED_RECEIVED';
    paidAt?: string;
  }[];
  allocations: { id: string; paymentClaimId: string; allocatedPaise: number }[];
};

export type WorkCaptureResult = {
  captureId: string;
  workEventId: string;
  paymentClaimIds: string[];
  allocationClaimIds: string[];
  legacyTransactionIds: string[];
  outboxEventId: string;
  agreedAmountPaise: number | null;
  reportedReceivedPaise: number;
  outstandingPaise: number | null;
  overpaidPaise: number;
  dataCompleteness: 'COMPLETE' | 'INCOMPLETE';
  handoffStatus: 'AWAITING_ASSESSMENT';
};

export type EvidenceAttachResult = {
  evidenceId: string;
  evidenceLinkId: string;
  fingerprint: string;
  targetType: string;
  targetId: string;
  claimVersion: number;
  outboxEventId: string;
};

export type ConfirmationLink = { requestId: string; path: string; expiresAt: string };
export type ConfirmationStatus = {
  status: 'NOT_REQUESTED' | 'AWAITING_RESPONSE' | 'RESPONDED' | 'EXPIRED';
  response: 'CONFIRMED' | 'DISPUTED' | 'NOT_PAID' | 'NOT_COMPLETED' | null;
  respondedAt: string | null;
};

export type Receivable = {
  workEventId: string;
  incomeStreamId: string;
  counterpartyName: string | null;
  description: string;
  workDate: string | null;
  completionStatus: string;
  agreedAmountPaise: number | null;
  reportedReceivedPaise: number;
  outstandingPaise: number | null;
  dataCompleteness: 'COMPLETE' | 'INCOMPLETE';
};

export const getOccupationTemplates = (token: string) =>
  request<OccupationTemplate[]>('/stage1/occupation-templates', { token });

export const getIncomeStreams = (token: string) =>
  request<IncomeStream[]>('/stage1/income-streams', { token });

export const createIncomeStream = (token: string, occupationCode: string, label: string) =>
  request<IncomeStream>('/stage1/income-streams', {
    method: 'POST',
    token,
    json: { occupationCode, label },
  });

export const getServices = (token: string, streamId: string) =>
  request<WorkerService[]>(`/stage1/income-streams/${streamId}/services`, { token });

export const createWorkCapture = (token: string, capture: WorkCapture) =>
  request<WorkCaptureResult>('/stage1/captures/work', { method: 'POST', token, json: capture });

export type WorkPayment = {
  envelope: WorkCapture['envelope'];
  payment: WorkCapture['payments'][number];
  allocatedPaise: number;
};

export type SimpleCaptureResult = {
  captureId: string;
  recordId: string;
  outboxEventId: string;
  status: 'RECORDED' | 'AWAITING_ASSESSMENT';
};

export type ExpenseCapture = {
  envelope: WorkCapture['envelope'];
  incomeStreamId?: string;
  amountPaise: number;
  category: string;
  description: string;
  paidAt?: string;
  paymentMethod: 'CASH' | 'UPI' | 'BANK' | 'OTHER' | 'UNKNOWN';
};

export type MovementCapture = {
  envelope: WorkCapture['envelope'];
  direction: 'IN' | 'OUT';
  amountPaise: number;
  category:
    | 'PERSONAL_TRANSFER' | 'OWN_TRANSFER' | 'CASH_DEPOSIT' | 'CASH_WITHDRAWAL'
    | 'LOAN' | 'REFUND' | 'COLLECTED_FOR_OTHER' | 'UNKNOWN';
  occurredAt?: string;
  description?: string;
};

export const addWorkPayment = (token: string, workEventId: string, payment: WorkPayment) =>
  request<WorkCaptureResult>(`/stage1/work-events/${workEventId}/payments`, {
    method: 'POST', token, json: payment,
  });

export const createExpenseCapture = (token: string, capture: ExpenseCapture) =>
  request<SimpleCaptureResult>('/stage1/captures/expense', { method: 'POST', token, json: capture });

export const createMovementCapture = (token: string, capture: MovementCapture) =>
  request<SimpleCaptureResult>('/stage1/captures/movement', { method: 'POST', token, json: capture });

export async function attachEvidence(
  token: string,
  targetId: string,
  uri: string,
  fileName: string,
  mimeType: string | null
): Promise<EvidenceAttachResult> {
  const form = new FormData();
  form.append('file', {
    uri,
    name: fileName || 'supporting-image.jpg',
    type: mimeType || 'image/jpeg',
  } as unknown as Blob);
  form.append('target_type', 'WORK_EVENT');
  form.append('target_id', targetId);
  form.append('claim_version', '1');
  form.append('assertion', 'Supporting evidence for this work claim');
  const response = await fetch(`${apiBaseUrl()}/stage1/evidence`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof body?.error?.code === 'string' ? body.error.code : 'EVIDENCE_UPLOAD_FAILED');
  }
  return body as EvidenceAttachResult;
}

export const getReceivables = (token: string) => request<Receivable[]>('/stage1/receivables', { token });

export const createConfirmationLink = (token: string, workEventId: string, language: 'en' | 'ta' | 'hi') =>
  request<ConfirmationLink>(`/stage1/work-events/${workEventId}/confirmation-links`, {
    method: 'POST', token, json: { language },
  });

export const getConfirmationStatus = (token: string, workEventId: string) =>
  request<ConfirmationStatus>(`/stage1/work-events/${workEventId}/confirmation-status`, { token });
