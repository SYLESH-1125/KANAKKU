import { request } from '@/api/client';

export type VerificationStatus = {
  status: 'NOT_VERIFIED' | 'PENDING' | 'VERIFIED_DEMO' | 'FAILED' | 'EXPIRED';
  referenceId?: string;
  maskedUan?: string;
  fullName?: string;
  occupation?: string;
  state?: string;
  verifiedAt?: string;
  failureReason?: string;
  method?: string;
  isMock: true;
};

export type VerificationSession = { sessionId: string; state: string; authorizationPath: string; expiresAt: string; isMock: true };

const root = '/verification/digilocker';
export const verificationStatus = (token: string) => request<VerificationStatus>(`${root}/status`, { token });
export const initiateVerification = (token: string) => request<VerificationSession>(`${root}/initiate`, { method: 'POST', token });
export const sendDemoOtp = (token: string, sessionId: string, identityKey: string) =>
  request<{ maskedMobile: string; demoOtp: string; resendAfterSeconds: number; expiresInSeconds: number }>(`${root}/mock/send-otp`, { method: 'POST', token, json: { sessionId, identityKey } });
export const verifyDemoOtp = (token: string, sessionId: string, otp: string) =>
  request<{ authenticated: true }>(`${root}/mock/verify-otp`, { method: 'POST', token, json: { sessionId, otp } });
export const giveDemoConsent = (token: string, sessionId: string, state: string, allow: boolean) =>
  request<{ status: string; code?: string; callbackPath?: string }>(`${root}/mock/consent`, { method: 'POST', token, json: { sessionId, state, allow } });
export const completeVerification = (token: string, sessionId: string, state: string, code: string) =>
  request<VerificationStatus>(`${root}/callback?session_id=${encodeURIComponent(sessionId)}&state=${encodeURIComponent(state)}&code=${encodeURIComponent(code)}`, { token });
export const cancelVerification = (token: string, sessionId: string) =>
  request<{ status: string }>(`${root}/cancel`, { method: 'POST', token, json: { sessionId } });
