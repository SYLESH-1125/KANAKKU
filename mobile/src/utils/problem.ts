import { ApiError } from '@/api/client';
import type { MessageKey } from '@/i18n/messages';

const known = [
  'WRONG_CODE',
  'CODE_EXPIRED',
  'CODE_TOO_SOON',
  'TOO_MANY_CODES',
  'NO_SMS',
  'CODE_NOT_SENT',
] as const satisfies MessageKey[];

/** What to tell the worker when the server could not do something. */
export function problemText(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'serverProblem';
  if (error.code === 'OFFLINE') return 'needsInternet';
  return known.find((code) => code === error.code) ?? 'serverProblem';
}
