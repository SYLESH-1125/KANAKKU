import { create } from 'zustand';

import { request } from '@/api/client';

import { clearStored, readStored, writeStored } from './token-store';

/** The notice the worker agrees to. Change it when the words of the notice change. */
export const NOTICE_VERSION = '2026-12-14';

export type Session = { token: string; workerId: string; phone: string };

type State = {
  /** Undefined until the phone's storage has been read. */
  session: Session | null | undefined;
};

export const useSession = create<State>()(() => ({ session: undefined }));

export async function loadSession(): Promise<void> {
  try {
    const stored = await readStored();
    useSession.setState({ session: stored ? (JSON.parse(stored) as Session) : null });
  } catch {
    useSession.setState({ session: null });
  }
}

export async function saveSession(session: Session): Promise<void> {
  await writeStored(JSON.stringify(session));
  useSession.setState({ session });
}

/** Forgets the session on this phone. Records are not touched. */
export async function forgetSession(): Promise<void> {
  await clearStored();
  useSession.setState({ session: null });
}

export type CodeSent = { challengeId: string; expiresInSeconds: number; testCode: string | null };

export const askForCode = (phone: string) =>
  request<CodeSent>('/auth/code', { method: 'POST', json: { phone } });

export const checkCode = (challengeId: string, code: string) =>
  request<Session & { isNew: boolean }>('/auth/verify', {
    method: 'POST',
    json: { challengeId, code, agreedToNotice: NOTICE_VERSION, isAdult: true },
  });

export const endSession = (token: string) =>
  request<void>('/auth/logout', { method: 'POST', token });

export const eraseAccount = (token: string) =>
  request<void>('/account', { method: 'DELETE', token });
