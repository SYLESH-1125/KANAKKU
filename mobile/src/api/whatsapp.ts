import type { Language } from '@/i18n/messages';

import { request } from './client';

export type WhatsAppState = {
  /** False when the server has no WhatsApp number set up. */
  available: boolean;
  linked: boolean;
  /** The KANAKKU WhatsApp number, digits only. */
  number: string;
};

export type LinkCode = { code: string; expiresInSeconds: number; number: string };

export const whatsAppState = (token: string) => request<WhatsAppState>('/whatsapp/link', { token });

export const newLinkCode = (token: string, language: Language) =>
  request<LinkCode>('/whatsapp/link', { method: 'POST', token, json: { language } });

export const unlinkWhatsApp = (token: string) =>
  request<void>('/whatsapp/link', { method: 'DELETE', token });

/** Opens a chat with KANAKKU with the code already typed in. The worker only presses send. */
export const chatLink = (number: string, code: string) =>
  `https://wa.me/${number}?text=${encodeURIComponent(`LINK ${code}`)}`;
