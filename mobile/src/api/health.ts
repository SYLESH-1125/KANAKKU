import { apiBaseUrl } from './base-url';

export type ServerState = 'connected' | 'databaseDown' | 'offline';

const TIMEOUT_MS = 5000;

export async function checkServer(): Promise<ServerState> {
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBaseUrl()}/health`, { signal: timer.signal });
    if (!response.ok) return 'offline';
    const body = (await response.json()) as { database?: string };
    return body.database === 'ok' ? 'connected' : 'databaseDown';
  } catch {
    return 'offline';
  } finally {
    clearTimeout(timeout);
  }
}
