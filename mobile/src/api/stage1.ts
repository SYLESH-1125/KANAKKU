import { File, UploadType } from 'expo-file-system';
import { Platform } from 'react-native';

import { ApiError, request } from './client';
import { apiBaseUrl } from './base-url';

export type OccupationTemplate = {
  code: string;
  version: number;
  label: string;
  services: { code: string; label: string; aliases: string[] }[];
};

export type InterpretationCandidate = {
  intent: string;
  paymentDirection: 'IN' | 'OUT' | 'UNKNOWN';
  economicPurpose: string;
  customerName: string | null;
  workDescription: string | null;
  serviceId: string | null;
  quantity: number | null;
  agreedAmountPaise: number | null;
  workDate: string | null;
  payments: { amountPaise: number; paymentMethod: 'CASH' | 'UPI' | 'BANK' | 'PLATFORM' | 'OTHER' | 'UNKNOWN'; status: 'REPORTED_RECEIVED' | 'PENDING' | 'FAILED' | 'UNKNOWN'; direction: 'IN' | 'OUT' | 'UNKNOWN'; economicPurpose: string; claimKind: string }[];
  dueDatePhrase: string | null;
  completionStatus: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'UNKNOWN';
  unresolvedFields: string[];
  conflictingFields: string[];
  clarificationCandidates: string[];
};

export type InterpretTextResponse = {
  candidate: InterpretationCandidate;
  rawModelCandidate: InterpretationCandidate | null;
  validationIssues: string[];
  modelUsed: string | null;
  safeForWorkCapture: boolean;
  reviewReasons: string[];
  provider: 'RULES' | 'OLLAMA' | 'GROQ';
  fallbackReason: string | null;
  requiresWorkerReview: true;
  saved: false;
};

export type TranscriptResponse = {
  transcript: string;
  language: 'ta' | 'hi' | 'en' | null;
  speakingLanguage: SpeakingLanguage;
  effectiveLanguage: 'ta' | 'hi' | 'en';
  languageReviewRequired: boolean;
  durationSeconds: number;
  provider: 'faster_whisper';
  model: string;
  requiresWorkerReview: true;
};

export type SpeakingLanguage = 'en' | 'ta' | 'mixed' | 'hi';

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
    parsedCandidate?: Record<string, unknown>;
    unresolvedFields?: string[];
  };
  incomeStreamId: string;
  workEventId: string;
  counterparty?: { displayName?: string };
  workDate?: string;
  dueDate?: string;
  platformSettlement?: {
    baseEarningsPaise: number;
    incentivesPaise: number;
    grossEarningsPaise: number;
    deductionsPaise: number;
    netSettlementPaise: number;
  };
  completionStatus: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'UNKNOWN';
  lineItems: {
    id: string;
    serviceId?: string;
    serviceLabel: string;
    quantity?: number;
    unit?: string;
    unitRatePaise?: number;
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

export type CsvImportResult = {
  importBatchId: string;
  sourceFilename: string;
  rowCount: number;
  status: 'NEEDS_REVIEW';
  observationIds: string[];
};

export type ConfirmationLink = { requestId: string; path: string; expiresAt: string };
export type ConfirmationStatus = {
  status: 'NOT_REQUESTED' | 'AWAITING_RESPONSE' | 'RESPONDED' | 'EXPIRED';
  response: 'CONFIRMED' | 'DISPUTED' | 'NOT_PAID' | 'NOT_COMPLETED' | null;
  respondedAt: string | null;
  expiresAt?: string | null;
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

export async function transcribeVoice(token: string, uri: string, speakingLanguage: SpeakingLanguage, appLanguage: 'en' | 'ta' | 'hi', signal?: AbortSignal, requestId?: string): Promise<TranscriptResponse> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  const timer = setTimeout(() => controller.abort(), 150_000);
  try {
    const url = `${apiBaseUrl()}/stage1/voice/transcribe`;
    const headers = { Authorization: `Bearer ${token}`, 'X-Speaking-Language': speakingLanguage,
      'X-App-Language': appLanguage, ...(requestId ? { 'X-Voice-Request-ID': requestId } : {}) };
    if (Platform.OS !== 'web') {
      const result = await new File(uri).upload(url, {
        uploadType: UploadType.MULTIPART,
        fieldName: 'file',
        mimeType: 'audio/mp4',
        headers,
        signal: controller.signal,
      });
      let body: (TranscriptResponse & { error?: { code?: string } }) | null = null;
      try { body = JSON.parse(result.body || 'null'); } catch { /* Preserve the HTTP status. */ }
      if (result.status < 200 || result.status >= 300) {
        throw new ApiError(typeof body?.error?.code === 'string' ? body.error.code : 'VOICE_TRANSCRIPTION_FAILED', result.status);
      }
      if (!body || typeof body.transcript !== 'string') throw new ApiError('VOICE_TRANSCRIPTION_FAILED', result.status);
      return body;
    }
    const audio = await fetch(uri, { signal: controller.signal }).then((response) => response.blob());
    const form = new FormData();
    form.append('file', audio, audio.type.includes('webm') ? 'kanakku-recording.webm' : 'kanakku-recording.m4a');
    const response = await fetch(url, { method: 'POST', headers, body: form, signal: controller.signal });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(typeof body?.error?.code === 'string' ? body.error.code : 'VOICE_TRANSCRIPTION_FAILED', response.status);
    return body as TranscriptResponse;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(signal?.aborted ? 'REQUEST_CANCELLED' : controller.signal.aborted ? 'NETWORK_TIMEOUT' : 'VOICE_UPLOAD_FAILED');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export const interpretCaptureText = async (
  token: string,
  text: string,
  language: 'ta' | 'hi' | 'en',
  incomeStreamId: string,
  signal?: AbortSignal,
  requestId?: string,
): Promise<InterpretTextResponse> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    deadline = setTimeout(() => {
      controller.abort();
      reject(new ApiError('NETWORK_TIMEOUT'));
    }, 45_000);
  });
  try {
    return await Promise.race([
      request<InterpretTextResponse>('/stage1/interpret/text', {
        method: 'POST', token, json: { text, language, incomeStreamId },
        timeoutMs: 45_000, signal: controller.signal, requestId,
      }),
      timedOut,
    ]);
  } finally {
    if (deadline) clearTimeout(deadline);
    signal?.removeEventListener('abort', abort);
  }
};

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
  mimeType: string | null,
  targetType: 'WORK_EVENT' | 'PAYMENT_CLAIM' = 'WORK_EVENT',
  claimVersion = 1,
): Promise<EvidenceAttachResult> {
  const form = new FormData();
  form.append('file', {
    uri,
    name: fileName || 'supporting-image.jpg',
    type: mimeType || 'image/jpeg',
  } as unknown as Blob);
  form.append('target_type', targetType);
  form.append('target_id', targetId);
  form.append('claim_version', String(claimVersion));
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

export const createConfirmationLink = (token: string, workEventId: string, language: 'en' | 'ta' | 'hi', replacePending = false) =>
  request<ConfirmationLink>(`/stage1/work-events/${workEventId}/confirmation-links`, {
    method: 'POST', token, json: { language, replacePending },
  });

export const createPaymentConfirmationLink = (token: string, workEventId: string, paymentId: string, language: 'en' | 'ta' | 'hi', replacePending = false) =>
  request<ConfirmationLink>(`/stage1/work-events/${workEventId}/payments/${paymentId}/confirmation-links`, {
    method: 'POST', token, json: { language, replacePending },
  });

export const getConfirmationStatus = (token: string, workEventId: string) =>
  request<ConfirmationStatus>(`/stage1/work-events/${workEventId}/confirmation-status`, { token });

export const getPaymentConfirmationStatus = (token: string, workEventId: string, paymentId: string) =>
  request<ConfirmationStatus>(`/stage1/work-events/${workEventId}/payments/${paymentId}/confirmation-status`, { token });

export async function importCsvHistory(
  token: string,
  clientRequestId: string,
  uri: string,
  fileName: string,
  mimeType?: string | null
): Promise<CsvImportResult> {
  const form = new FormData();
  form.append('file', {
    uri,
    name: fileName,
    type: mimeType || 'text/csv',
  } as unknown as Blob);
  form.append('client_request_id', clientRequestId);
  form.append('source_name', fileName);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/stage1/imports/csv`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError('OFFLINE');
  } finally {
    clearTimeout(timer);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(typeof body?.error?.code === 'string' ? body.error.code : 'CSV_IMPORT_FAILED', response.status);
  }
  return body as CsvImportResult;
}
