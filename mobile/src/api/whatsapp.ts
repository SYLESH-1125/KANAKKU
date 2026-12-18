import type { Language } from '@/i18n/messages';

import { request } from './client';

export type WhatsAppState = {
  /** False when the server has no WhatsApp number set up. */
  available: boolean;
  linked: boolean;
  /** Shared synthetic accounts cannot claim ownership of a real alternate sender. */
  demoSynthetic: boolean;
  /** The KANAKKU WhatsApp number, digits only. */
  number: string;
  linkedNumberMasked: string | null;
  pendingNumberMasked: string | null;
  expiresAt: string | null;
};

export type LinkCode = { code: string; expiresInSeconds: number; number: string; intendedNumberMasked: string };

export const whatsAppState = (token: string) => request<WhatsAppState>('/whatsapp/link', { token });

export const newLinkCode = (token: string, language: Language, intendedNumber?: string, replaceExisting = false) =>
  request<LinkCode>('/whatsapp/link', {
    method: 'POST', token, json: { language, intendedNumber: intendedNumber ?? null, replaceExisting },
  });

export const cancelLinkCode = (token: string) =>
  request<void>('/whatsapp/link/pending', { method: 'DELETE', token });

export const unlinkWhatsApp = (token: string) =>
  request<void>('/whatsapp/link', { method: 'DELETE', token });

/** Opens a chat with KANAKKU with the code already typed in. The worker only presses send. */
export const chatLink = (number: string, code: string) =>
  `https://wa.me/${number}?text=${encodeURIComponent(`LINK ${code}`)}`;
