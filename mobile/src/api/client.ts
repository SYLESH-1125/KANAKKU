import { apiBaseUrl } from './base-url';

/** Any request that did not work. OFFLINE means the server was never reached. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status = 0
  ) {
    super(code);
  }
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  token?: string;
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as it is. */
  bytes?: Uint8Array<ArrayBuffer>;
  timeoutMs?: number;
  signal?: AbortSignal;
  requestId?: string;
};

async function send(path: string, options: Options): Promise<Response> {
  const { method = 'GET', token, json, bytes, timeoutMs = 20_000, signal, requestId } = options;
  const timer = new AbortController();
  const abort = () => timer.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) timer.abort();
  const timeout = setTimeout(() => timer.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(bytes ? { 'Content-Type': 'application/octet-stream' } : {}),
        ...(requestId ? { 'X-Voice-Request-ID': requestId } : {}),
      },
      body: json !== undefined ? JSON.stringify(json) : bytes,
      signal: timer.signal,
    });
  } catch {
    throw new ApiError(signal?.aborted ? 'REQUEST_CANCELLED' : timer.signal.aborted ? 'NETWORK_TIMEOUT' : 'BACKEND_UNREACHABLE');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  const code: unknown = body?.error?.code;
  // The development address answers for a server that is switched off.
  if (code === 'SERVER_OFFLINE') throw new ApiError('BACKEND_UNREACHABLE');
  if (response.status === 404 && path.startsWith('/auth/')) throw new ApiError('API_NOT_FOUND', 404);
  throw new ApiError(typeof code === 'string' ? code : 'SERVER', response.status);
}

export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const response = await send(path, options);
  if (__DEV__ && options.requestId) console.info(`[VOICE][${options.requestId}] http_response_received status=${response.status}`);
  try {
    const body = response.status === 204 ? undefined : await response.json();
    if (__DEV__ && options.requestId) console.info(`[VOICE][${options.requestId}] response_parsed`);
    return body as T;
  } catch {
    if (__DEV__ && options.requestId) console.info(`[VOICE][${options.requestId}] response_parse_failed`);
    throw new ApiError('INVALID_SERVER_RESPONSE', response.status);
  }
}

export async function download(path: string, token: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await send(path, { token, timeoutMs: 60_000 });
  return new Uint8Array(await response.arrayBuffer());
}
