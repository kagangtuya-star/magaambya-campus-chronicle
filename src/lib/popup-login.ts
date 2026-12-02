import { apiFetch } from './api-client';
import { applicationUrl, setBrowserSession, useBearerMode } from './browser-session';

export const AUTH_RESULT_TYPE = 'campus-chronicle.auth.result';
const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), value => value.toString(16).padStart(2, '0')).join('');

export function isAuthResult(event: MessageEvent, popup: Window, origin: string, requestId: string): boolean {
  return event.origin === origin && event.source === popup && event.data?.type === AUTH_RESULT_TYPE && event.data.requestId === requestId;
}

// Must be invoked synchronously from a click handler, before any await.
export function popupLogin(): { result: Promise<void>; cancel: () => void } {
  const requestId = randomHex(16);
  const verifier = randomHex(32);
  let service = applicationUrl('/');
  const popup = window.open('about:blank', `sealchat-connect-${requestId}`, 'width=520,height=680');
  if (!popup) throw new Error('弹窗被浏览器拦截，请允许弹窗后重试');
  useBearerMode();
  const controller = new AbortController();
  let settled = false;
  let exchanging = false;
  let rejectResult: (reason: Error) => void;
  let poll: ReturnType<typeof setInterval>;
  let timeout: ReturnType<typeof setTimeout>;
  const cleanup = () => {
    window.removeEventListener('message', onMessage);
    clearInterval(poll);
    clearTimeout(timeout);
    controller.abort();
    if (!popup.closed) popup.close();
  };
  const fail = (error: Error) => {
    if (settled) return;
    settled = true;
    cleanup();
    rejectResult(error);
  };
  let resolveResult: () => void;
  const onMessage = async (event: MessageEvent) => {
    if (settled || exchanging || !isAuthResult(event, popup, service.origin, requestId)) return;
    exchanging = true;
    // Closing the popup is expected after a valid message; exchange may still be in flight.
    clearInterval(poll);
    window.removeEventListener('message', onMessage);
    try {
      if (event.data.ok !== true || typeof event.data.handoffCode !== 'string') throw new Error(event.data.message || '认证未完成');
      const exchanged = await fetch(new URL('/api/embed/exchange', service), {
        method: 'POST', credentials: 'omit', redirect: 'error', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, verifier, handoffCode: event.data.handoffCode }), signal: controller.signal,
      });
      if (!exchanged.ok) throw new Error('认证交接失败，请重新认证');
      const session = await exchanged.json();
      if (settled) return;
      // Identity is obtained from a protected API, never from popup messages.
      const verified = await fetch(new URL('/api/embed/session', service), {
        credentials: 'omit', redirect: 'error', signal: controller.signal,
        headers: { Authorization: `Bearer ${session.sessionToken}` },
      });
      if (!verified.ok) throw new Error('应用会话验证失败，请重新认证');
      const { expiresAt } = await verified.json();
      if (settled) return;
      setBrowserSession(session.sessionToken, Date.parse(expiresAt), service.href);
      settled = true;
      cleanup();
      resolveResult();
    } catch (error) { fail(error instanceof Error ? error : new Error('认证失败')); }
  };
  const result = new Promise<void>((resolve, reject) => { resolveResult = resolve; rejectResult = reject; });
  window.addEventListener('message', onMessage);
  poll = setInterval(() => { if (popup.closed) fail(new Error('认证窗口已关闭，请重试')); }, 500);
  timeout = setTimeout(() => fail(new Error('认证等待超时，请重试')), 600_000);
  void apiFetch<{ startUrl: string }>('/api/embed/prepare', {
    method: 'POST', body: JSON.stringify({ requestId, verifier }), signal: controller.signal,
  }).then(({ startUrl }) => {
    if (settled) return;
    const start = applicationUrl(startUrl);
    if (!['https:', 'http:'].includes(start.protocol) || start.username || start.password ||
        start.pathname !== '/auth/sealchat/start') throw new Error('无效的认证地址');
    service = new URL('/', start);
    popup.location.replace(start.href);
  }).catch(error => fail(error instanceof Error ? error : new Error('无法发起认证')));
  return { result, cancel: () => fail(new Error('认证已取消')) };
}
