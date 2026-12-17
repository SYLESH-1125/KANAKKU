import { request } from './client';

export type AccountStatus = { demoSynthetic: boolean };
export const getAccountStatus = (token: string) => request<AccountStatus>('/account', { token });
