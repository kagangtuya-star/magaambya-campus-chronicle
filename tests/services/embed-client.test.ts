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
  it('restores only after verification and uses the server deadline; logout survives reload', async () => {
    const records = new Map<string, string>();
    Object.assign(browser, { sessionStorage: {
      getItem: (k: string) => records.get(k) ?? null, removeItem: (k: string) => records.delete(k),
      setItem: (k: string, v: string) => records.set(k, v),
    } });
    const reload = async () => { vi.resetModules(); return import('@/lib/browser-session'); };
    const end = Date.now() + 60_000;
    setBrowserSession(token, end, origin);
    const fresh = await reload();
    expect(fresh.browserToken()).toBeUndefined();
    fetchMock.mockResolvedValueOnce(json({ authConfig: { serviceOrigin: origin } }))
      .mockResolvedValueOnce(json({ expiresAt: new Date(end).toISOString() }));
    await fresh.restoreBrowserSession(new AbortController().signal);
    expect(fresh.browserToken()).toBe(token);
    expect(fetchMock.mock.calls[0][1].headers).toBeUndefined();
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ credentials: 'omit', headers: { Authorization: `Bearer ${token}` } });
    await (await import('@/lib/api-client')).logout();
    expect(records.size).toBe(0);
    const afterLogout = await reload();
    await afterLogout.restoreBrowserSession(new AbortController().signal);
    expect(afterLogout.browserToken()).toBeUndefined();
    setBrowserSession(token, end, origin);
    vi.setSystemTime(end);
    const expired = await reload();
    await expired.restoreBrowserSession(new AbortController().signal);
    expect(records.size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('isolates origins, rejects a changed service and ignores a late unauthorized restore', async () => {
    const records = new Map<string, string>();
    Object.assign(browser, { sessionStorage: {
      getItem: (k: string) => records.get(k) ?? null, removeItem: (k: string) => records.delete(k),
      setItem: (k: string, v: string) => records.set(k, v),
    } });
    const end = Date.now() + 60_000;
    setBrowserSession(token, end, origin);
    vi.resetModules();
    const fresh = await import('@/lib/browser-session');
    const signal = new AbortController().signal;
    browser.location = new URL(`${origin}:444/login`);
    await fresh.restoreBrowserSession(signal);
    expect(fetchMock).not.toHaveBeenCalled();
    browser.location = new URL(origin);
    fetchMock.mockResolvedValueOnce(json({ authConfig: { serviceOrigin: `${origin}:444` } }));
    await fresh.restoreBrowserSession(signal);
    expect(records.size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    setBrowserSession(token, end, origin);
    let release!: (res: Response) => void;
    fetchMock.mockResolvedValueOnce(json({ authConfig: { serviceOrigin: origin } }))
      .mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }));
    const restoring = fresh.restoreBrowserSession(signal);
    await flush();
    fresh.setBrowserSession('b'.repeat(43), end, origin);
    release(json({}, 401));
    await restoring;
    expect(fresh.browserToken()).toBe('b'.repeat(43));
    expect(JSON.parse([...records.values()][0]).token).toBe('b'.repeat(43));
  });

  it.each(['opaque', 'denied'])('keeps %s sessions in memory only', async mode => {
    const access = vi.fn(() => { throw new Error('Storage denied'); });
    Object.assign(browser, { origin: mode === 'opaque' ? 'null' : origin });
    Object.defineProperty(browser, 'sessionStorage', { get: access });
    setBrowserSession(token, Date.now() + 60_000, origin);
    expect(browserToken()).toBe(token);
    vi.resetModules();
    const fresh = await import('@/lib/browser-session');
    await fresh.restoreBrowserSession(new AbortController().signal);
    expect(fresh.browserToken()).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    if (mode === 'opaque') expect(access).not.toHaveBeenCalled();
  });

  it('ordinary pages ignore iframe storage; verification retries offline but discards a revoked token', async () => {
    let raw: string | null = null;
    Object.assign(browser, { sessionStorage: {
      getItem: () => raw, removeItem: () => { raw = null; }, setItem: (_key: string, value: string) => { raw = value; },
    } });
    setBrowserSession(token, Date.now() + 60_000, origin);
    vi.resetModules();
    const fresh = await import('@/lib/browser-session');
    browser.top = browser.self;
    const signal = new AbortController().signal;
    await fresh.restoreBrowserSession(signal);
    expect(fresh.browserToken()).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    browser.top = {};
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(fresh.restoreBrowserSession(signal)).rejects.toThrow('offline');
    expect(raw).not.toBeNull();
    fetchMock.mockResolvedValueOnce(json({ authConfig: { serviceOrigin: origin } }))
      .mockResolvedValueOnce(json({}, 401));
    await fresh.restoreBrowserSession(signal);
    expect(raw).toBeNull();
    expect(fresh.browserToken()).toBeUndefined();
  });
  it('sends Bearer with omitted credentials for JSON, multipart and absolute service URLs', async () => {
    setBrowserSession(token, Date.now() + 900_000, origin);
    await apiFetch('/api/campaigns', { method: 'POST', body: '{}' });
    expect(fetchMock.mock.calls[0][1].credentials).toBe('omit');
    expect(fetchMock.mock.calls[0][1].headers.get('authorization')).toBe(`Bearer ${token}`);
    const form = new FormData();
    form.append('file', new Blob(['test']), 'test.png');
    await apiFetch('/api/uploads', { method: 'POST', body: form });
    expect(fetchMock.mock.calls[1][1].headers.has('content-type')).toBe(false);
    await expect(apiFetch('https://api.example/api/campaigns')).rejects.toThrow('其他来源');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await apiFetch(`${origin}/api/campaigns`);
    expect(fetchMock.mock.calls[2][1].headers.get('authorization')).toBe(`Bearer ${token}`);
    expect(fetchMock.mock.calls[2][1].credentials).toBe('omit');
  });

  it('clears expired or unauthorized tokens; logout clears memory even when the network fails', async () => {
    setBrowserSession(token, Date.now() + 1000, origin);
    vi.advanceTimersByTime(1000);
    expect(browserToken()).toBeUndefined();
    setBrowserSession(token, Date.now() + 900_000, origin);
    fetchMock.mockResolvedValueOnce(json({ error: 'expired' }, 401));
    await expect(apiFetch('/api/campaigns')).rejects.toThrow('expired');
    expect(browserToken()).toBeUndefined();
    setBrowserSession(token, Date.now() + 900_000, origin);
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
      return json({ user: { id: 'user' }, expiresAt: new Date(Date.now() + 900_000).toISOString() });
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
