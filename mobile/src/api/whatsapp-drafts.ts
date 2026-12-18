import { request } from './client';

export type WhatsAppDraft = {
  id: string;
  status: 'OPEN' | 'SAVED' | 'DROPPED';
  source: 'WHATSAPP';
  receivedAt: string;
  amountPaise: number | null;
  customerName: string | null;
  description: string | null;
  paymentMethod: string | null;
  direction: 'IN' | 'OUT' | null;
  category: string | null;
  occurredOn: string | null;
  suggestedOccupationCode: string | null;
  missingFields: string[];
  hasReceipt: boolean;
  workEventId?: string | null;
};

export type WhatsAppDraftEdit = {
  amountPaise?: number;
  customerName?: string | null;
  description?: string;
  paymentMethod?: 'CASH' | 'UPI' | 'BANK' | 'OTHER';
  direction?: 'IN' | 'OUT';
  category?: string;
  occurredOn?: string | null;
};

export const getWhatsAppDrafts = (token: string) =>
  request<WhatsAppDraft[]>('/whatsapp/drafts?include_saved=true', { token });

export const getWhatsAppDraft = (token: string, id: string) =>
  request<WhatsAppDraft>(`/whatsapp/drafts/${encodeURIComponent(id)}`, { token });

export const updateWhatsAppDraft = (token: string, id: string, edit: WhatsAppDraftEdit) =>
  request<WhatsAppDraft>(`/whatsapp/drafts/${encodeURIComponent(id)}`, {
    method: 'PUT', token, json: edit,
  });

export const confirmWhatsAppDraft = (token: string, id: string, input: {
  incomeStreamId?: string | null;
  workValuePaise?: number | null;
  settlementWorkId?: string | null;
}) => request<{ status: 'SAVED'; recordId: string; workEventId: string | null }>(
  `/whatsapp/drafts/${encodeURIComponent(id)}/confirm`, { method: 'POST', token, json: input },
);

export const discardWhatsAppDraft = (token: string, id: string) =>
  request<void>(`/whatsapp/drafts/${encodeURIComponent(id)}`, { method: 'DELETE', token });
