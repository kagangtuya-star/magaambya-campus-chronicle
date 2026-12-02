import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, logout } from '@/lib/api-client';
import { browserToken, clearBrowserSession, setBrowserSession } from '@/lib/browser-session';
import { AUTH_RESULT_TYPE, popupLogin } from '@/lib/popup-login';

const origin = 'https://campus.example';
const token = 'a'.repeat(43);
let browser: EventTarget & { location: URL; top: object; self: object; open: ReturnType<typeof vi.fn> };
let popup: { closed: boolean; close: ReturnType<typeof vi.fn>; location: { replace: ReturnType<typeof vi.fn> } };
let fetchMock: ReturnType<typeof vi.fn>;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };

function emit(requestId: string, overrides: Record<string, unknown> = {}) {
  browser.dispatchEvent(Object.assign(new Event('message'), {
    origin, source: popup, data: { type: AUTH_RESULT_TYPE, requestId, ok: true, handoffCode: 'c'.repeat(43) }, ...overrides,
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  popup = { closed: false, close: vi.fn(() => { popup.closed = true; }), location: { replace: vi.fn() } };
  browser = Object.assign(new EventTarget(), { location: new URL(`${origin}/login`), top: {}, self: {}, open: vi.fn(() => popup) });
  vi.stubGlobal('window', browser);
  clearBrowserSession();
  fetchMock = vi.fn(async () => json({}));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  clearBrowserSession();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('embedded browser session', () => {
  it('sends Bearer with omitted credentials for JSON, multipart and absolute service URLs', async () => {
    setBrowserSession(token, 900);
    await apiFetch('/api/campaigns', { method: 'POST', body: '{}' });
    expect(fetchMock.mock.calls[0][1].credentials).toBe('omit');
    expect(fetchMock.mock.calls[0][1].headers.get('authorization')).toBe(`Bearer ${token}`);
    const form = new FormData();
    form.append('file', new Blob(['test']), 'test.png');
    await apiFetch('/api/uploads', { method: 'POST', body: form });
    expect(fetchMock.mock.calls[1][1].headers.has('content-type')).toBe(false);
    await apiFetch('https://api.example/api/campaigns');
    expect(fetchMock.mock.calls[2][0]).toBe('https://api.example/api/campaigns');
    expect(fetchMock.mock.calls[2][1].headers.get('authorization')).toBe(`Bearer ${token}`);
    expect(fetchMock.mock.calls[2][1].credentials).toBe('omit');
  });

  it('clears expired or unauthorized tokens; logout clears memory even when the network fails', async () => {
    setBrowserSession(token, 1);
    vi.advanceTimersByTime(1000);
    expect(browserToken()).toBeUndefined();
    setBrowserSession(token, 900);
    fetchMock.mockResolvedValueOnce(json({ error: 'expired' }, 401));
    await expect(apiFetch('/api/campaigns')).rejects.toThrow('expired');
    expect(browserToken()).toBeUndefined();
    setBrowserSession(token, 900);
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(logout()).rejects.toThrow('offline');
    expect(browserToken()).toBeUndefined();
  });

  it.each([origin, 'https://service.example'])('completes popup login with service %s and follows that service for APIs', async (serviceOrigin) => {
    let preparedInput: { requestId: string; verifier: string };
    fetchMock.mockImplementation(async (url: string | URL, init: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/prepare')) {
        preparedInput = JSON.parse(init.body as string);
        expect(browser.open).toHaveBeenCalledOnce();
        return json({ startUrl: `${serviceOrigin}/auth/sealchat/start?flow=test` });
      }
      if (target.endsWith('/exchange')) {
        expect(target).toBe(`${serviceOrigin}/api/embed/exchange`);
        expect(JSON.parse(init.body as string)).toMatchObject(preparedInput!);
        return json({ sessionToken: token, expiresIn: 900 });
      }
      return json({ user: { id: 'user' } });
    });
    const attempt = popupLogin();
    await flush();
    expect(popup.location.replace).toHaveBeenCalledWith(`${serviceOrigin}/auth/sealchat/start?flow=test`);
    emit(preparedInput!.requestId, { origin: 'https://evil.example' });
    emit(preparedInput!.requestId, { source: {}, origin: serviceOrigin });
    emit('wrong-request', { origin: serviceOrigin });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    emit(preparedInput!.requestId, { origin: serviceOrigin });
    await attempt.result;
    expect(browserToken()).toBe(token);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [, init] of fetchMock.mock.calls) expect(init.credentials).toBe('omit');
    expect(popup.closed).toBe(true);
    await apiFetch('/api/campaigns');
    expect(fetchMock.mock.calls[3][0]).toBe(`${serviceOrigin}/api/campaigns`);
    expect(fetchMock.mock.calls[3][1].headers.get('authorization')).toBe(`Bearer ${token}`);
  });

  it('does not navigate when popup opening is blocked', () => {
    browser.open.mockReturnValue(null);
    expect(() => popupLogin()).toThrow('拦截');
    expect(browser.location.href).toBe(`${origin}/login`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['prepare', 'exchange', 'session'])('ignores late %s results after cancellation', async (stage) => {
    let input: { requestId: string };
    let release: (value: Response) => void = () => {};
    fetchMock.mockImplementation(async (url: string | URL, init: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/prepare')) input = JSON.parse(init.body as string);
      if (target.endsWith(`/${stage}`)) return new Promise<Response>(resolve => { release = resolve; });
      if (target.endsWith('/prepare')) return json({ startUrl: `${origin}/auth/sealchat/start?flow=test` });
      if (target.endsWith('/exchange')) return json({ sessionToken: token, expiresIn: 900 });
      return json({ user: {} });
    });
    const attempt = popupLogin();
    const rejected = expect(attempt.result).rejects.toThrow('取消');
    await flush();
    if (stage !== 'prepare') { emit(input!.requestId); await flush(); }
    attempt.cancel();
    release(json(stage === 'prepare' ? { startUrl: `${origin}/auth/sealchat/start?flow=test` }
      : stage === 'exchange' ? { sessionToken: token, expiresIn: 900 } : { user: {} }));
    await rejected;
    await flush();
    expect(browserToken()).toBeUndefined();
    if (stage === 'prepare') expect(popup.location.replace).not.toHaveBeenCalled();
  });

  it.each(['closed', 'timeout'])('cleans up on popup %s', async (reason) => {
    fetchMock.mockResolvedValue(json({ startUrl: `${origin}/auth/sealchat/start?flow=test` }));
    const attempt = popupLogin();
    const rejected = expect(attempt.result).rejects.toThrow(reason === 'closed' ? '关闭' : '超时');
    if (reason === 'closed') popup.closed = true;
    await vi.advanceTimersByTimeAsync(reason === 'closed' ? 500 : 600_000);
    await rejected;
    expect(browserToken()).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});
