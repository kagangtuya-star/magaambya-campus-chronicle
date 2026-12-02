import { applicationUrl, browserToken, clearBrowserSession, isBearerMode } from './browser-session';

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  const bearer = isBearerMode();
  const token = bearer ? browserToken() : undefined;
  if (bearer) {
    headers.set('X-Campus-Session', 'bearer');
    headers.delete('Authorization');
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  const requestUrl = bearer ? applicationUrl(url).href : url;
  if (token && applicationUrl(requestUrl).origin !== applicationUrl('/').origin)
    throw new Error('应用凭据不能发送到其他来源');
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(requestUrl, {
    ...options,
    headers,
    credentials: bearer ? 'omit' : 'same-origin',
    ...(bearer ? { redirect: 'error' as const } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) clearBrowserSession(token);
    throw new ApiClientError(
      res.status,
      data.code || 'API_ERROR',
      data.error || data.message || `请求失败 (${res.status})`,
      data.details
    );
  }
  if (bearer && token && new URL(requestUrl, window.location.href).pathname === '/api/auth/logout') clearBrowserSession(token);
  return data as T;
}

export async function logout(): Promise<void> {
  const bearer = isBearerMode();
  const token = browserToken();
  try { await apiFetch('/api/auth/logout', { method: 'POST' }); }
  finally { if (bearer && token) clearBrowserSession(token); }
}
