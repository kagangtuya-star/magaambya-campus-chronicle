import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';

const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock('next/headers', () => ({
  headers: async () => context.headers,
  cookies: async () => ({ get: (name: string) => {
    const value = context.headers.get('cookie')?.split(';').map(v => v.trim()).find(v => v.startsWith(`${name}=`))?.slice(name.length + 1);
    return value ? { value } : undefined;
  } }),
}));

import { ensureSchemaInitialized, getDb, getSqlite, resetGlobalDbForTests } from '@/db';
import { authStates, embedHandoffs, embedRequests, embedSessions, sessions } from '@/db/schema';
import { createAuthState, createSessionForUser, getCurrentUser, getUserBySessionToken, stateCookieName, upsertUserFromSealChatIdentity } from '@/services/auth.service';
import { createEmbedHandoff, embedRequestForState, exchangeEmbedHandoff, getEmbedSession, prepareEmbedLogin, startEmbedLogin } from '@/services/embed-auth.service';
import { safeReturnPath } from '@/lib/auth-policy';
import { POST as prepareRoute } from '@/app/api/embed/prepare/route';
import { POST as exchangeRoute } from '@/app/api/embed/exchange/route';
import { GET as sessionRoute } from '@/app/api/embed/session/route';
import { POST as logoutRoute } from '@/app/api/embed/logout/route';
import { POST as appLogoutRoute } from '@/app/api/auth/logout/route';
import { GET as startRoute } from '@/app/auth/sealchat/start/route';
import { GET as callbackRoute } from '@/app/auth/sealchat/callback/route';
import { GET as campaignsRoute } from '@/app/api/campaigns/route';
import { createCampaign } from '@/services/campaign.service';
import { middleware } from '@/middleware';

const origin = 'https://campus.example';
const requestId = 'a'.repeat(32);
const verifier = 'b'.repeat(64);
let tmp: string;
let server: Server;
let userId: string;
let exchanges = 0;

function request(route: string, body?: unknown, headers: Record<string, string> = {}) {
  const req = new NextRequest(`${origin}${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: origin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  context.headers = req.headers;
  return req;
}

function handoff(from = origin) {
  const prepared = prepareEmbedLogin({ requestId, verifier }, from);
  const state = createAuthState({ popup: true }).state;
  startEmbedLogin(new URL(prepared.startUrl).searchParams.get('flow')!, state);
  return createEmbedHandoff(embedRequestForState(state)!, userId);
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-embed-'));
  vi.stubEnv('DATABASE_PATH', path.join(tmp, 'test.db'));
  vi.stubEnv('PUBLIC_URL', origin);
  vi.stubEnv('CAMPUS_PUBLIC_URL', origin);
  vi.stubEnv('SESSION_SECRET', 'test-session-secret');
  vi.stubEnv('SEALCHAT_CLIENT_ID', 'scc_test');
  vi.stubEnv('SEALCHAT_CLIENT_SECRET', 'scs_test');
  resetGlobalDbForTests();
  server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    const input = JSON.parse(body);
    exchanges++;
    expect(input.client_secret).toBe('scs_test');
    expect(input.redirect_uri).toBe(`${origin}/auth/sealchat/callback`);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ sub: 'embed_user', username: 'embed_alice', nickname: 'Alice',
      clientId: input.code === 'bad-client' ? 'other' : 'scc_test', intent: input.code === 'bad-intent' ? 'bind' : 'login' }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  vi.stubEnv('SEALCHAT_URL', `http://127.0.0.1:${(server.address() as { port: number }).port}`);
  userId = upsertUserFromSealChatIdentity({ sub: 'embed_user', username: 'embed_alice', intent: 'login', clientId: 'scc_test' }).id;
});

beforeEach(() => {
  context.headers = new Headers();
  for (const table of [embedHandoffs, embedRequests, embedSessions, authStates, sessions]) getDb().delete(table).run();
});

afterAll(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  resetGlobalDbForTests();
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('cross-site application session', () => {
  it('completes prepare → top-level callback → handoff → protected business API → logout without cookies', async () => {
    const prepared = await prepareRoute(request('/api/embed/prepare', { requestId, verifier }));
    expect(prepared.status).toBe(200);
    expect(prepared.headers.get('set-cookie')).toBeNull();
    const { startUrl } = await prepared.json();
    expect(startUrl).not.toContain(verifier);
    const started = await startRoute(request(new URL(startUrl).pathname + new URL(startUrl).search));
    const state = new URL(started.headers.get('location')!).searchParams.get('state')!;
    const cookie = `${stateCookieName(state)}=${state}`;
    expect(started.headers.get('set-cookie')).toContain(`${cookie};`);
    const callback = await callbackRoute(request(`/auth/sealchat/callback?state=${state}&code=good`, undefined, { Cookie: cookie }));
    const html = await callback.text();
    expect(html).toContain(`postMessage(payload, "${origin}")`);
    expect(html).not.toContain('cc_session=');
    expect(callback.headers.get('set-cookie')).not.toContain('cc_session');
    const handoffCode = /"handoffCode":"([A-Za-z0-9_-]+)"/.exec(html)![1];
    const exchanged = await exchangeRoute(request('/api/embed/exchange', { handoffCode, requestId, verifier }));
    expect(exchanged.status).toBe(200);
    const { sessionToken, expiresIn } = await exchanged.json();
    expect(expiresIn).toBe(900);
    const authorization = { Authorization: `Bearer ${sessionToken}` };
    const session = await sessionRoute(request('/api/embed/session', undefined, authorization));
    expect((await session.json()).user.id).toBe(userId);
    createCampaign({ userId, name: 'Embed campaign', rulePackSlug: 'magaambya-sot-v1', variantKey: 'standard_4vol' });
    request('/api/campaigns', undefined, authorization);
    const campaigns = await campaignsRoute();
    expect(campaigns.status).toBe(200);
    expect((await campaigns.json()).campaigns.some((c: { name: string }) => c.name === 'Embed campaign')).toBe(true);
    expect((await logoutRoute(request('/api/embed/logout', {}, authorization))).status).toBe(200);
    expect((await sessionRoute(request('/api/embed/session', undefined, authorization))).status).toBe(401);
  });

  it('binds handoff to verifier, origin and request ID; wrong attempts cannot burn it; replay fails', () => {
    const handoffCode = handoff();
    const input = { handoffCode, requestId, verifier };
    expect(() => exchangeEmbedHandoff({ ...input, verifier: 'c'.repeat(64) }, origin)).toThrow();
    expect(() => exchangeEmbedHandoff({ ...input, requestId: 'c'.repeat(32) }, origin)).toThrow();
    expect(() => exchangeEmbedHandoff(input, 'null')).toThrow();
    const { sessionToken } = exchangeEmbedHandoff(input, origin);
    expect(() => exchangeEmbedHandoff(input, origin)).toThrow();
    expect(getUserBySessionToken(sessionToken)).toBeNull();
    expect(getDb().select().from(embedSessions).get()!.tokenHash).not.toBe(sessionToken);
  });

  it.each(['https://external.example', 'http://localhost:4321'])('accepts an unlisted origin %s throughout the session flow', (from) => {
    const sessionToken = exchangeEmbedHandoff({ handoffCode: handoff(from), requestId, verifier }, from).sessionToken;
    expect(getEmbedSession(new Headers({ Origin: from, Authorization: `Bearer ${sessionToken}` }))?.user.id).toBe(userId);
  });

  it('rejects expired preparation, handoff and session, and allows only one start', () => {
    const { startUrl } = prepareEmbedLogin({ requestId, verifier }, origin);
    const id = new URL(startUrl).searchParams.get('flow')!;
    startEmbedLogin(id, 'state-one');
    expect(() => startEmbedLogin(id, 'state-two')).toThrow();
    const unstarted = new URL(prepareEmbedLogin({ requestId, verifier }, origin).startUrl).searchParams.get('flow')!;
    getDb().update(embedRequests).set({ expiresAt: Date.now() - 1 }).run();
    expect(() => startEmbedLogin(unstarted, 'state-three')).toThrow();
    const handoffCode = handoff();
    getDb().update(embedHandoffs).set({ expiresAt: Date.now() - 1 }).run();
    expect(() => exchangeEmbedHandoff({ handoffCode, requestId, verifier }, origin)).toThrow();
    const active = exchangeEmbedHandoff({ handoffCode: handoff(), requestId, verifier }, origin);
    getDb().update(embedSessions).set({ expiresAt: Date.now() - 1 }).run();
    expect(getEmbedSession(new Headers({ Authorization: `Bearer ${active.sessionToken}` }))).toBeNull();
  });

  it('allows only one of two simultaneous exchange requests to succeed', async () => {
    const handoffCode = handoff();
    const input = { handoffCode, requestId, verifier };
    const results = await Promise.all([
      exchangeRoute(request('/api/embed/exchange', input)),
      exchangeRoute(request('/api/embed/exchange', input)),
    ]);
    expect(results.map(result => result.status).sort()).toEqual([200, 400]);
    expect(getDb().select().from(embedSessions).all()).toHaveLength(1);
  });

  it('does not establish a Cookie session after an expired preparation has been pruned', async () => {
    const { startUrl } = prepareEmbedLogin({ requestId, verifier }, origin);
    const started = await startRoute(request(new URL(startUrl).pathname + new URL(startUrl).search));
    const state = new URL(started.headers.get('location')!).searchParams.get('state')!;
    const record = getDb().select().from(embedRequests).get()!;
    expect(getDb().select().from(authStates).where(eq(authStates.state, state)).get()!.expiresAt).toBe(record.expiresAt);
    vi.spyOn(Date, 'now').mockReturnValue(record.expiresAt + 1);
    try {
      prepareEmbedLogin({ requestId, verifier }, origin); // prunes both the expired preparation and its context
      const callback = await callbackRoute(request(`/auth/sealchat/callback?state=${state}&code=good`, undefined,
        { Cookie: `${stateCookieName(state)}=${state}` }));
      expect(callback.headers.get('set-cookie')).not.toContain('cc_session');
      expect(getDb().select().from(sessions).all()).toHaveLength(0);
    } finally { vi.restoreAllMocks(); }
  });

  it('supports opaque origins and never falls back from Bearer to a Cookie identity', async () => {
    const sessionToken = exchangeEmbedHandoff({ handoffCode: handoff('null'), requestId, verifier }, 'null').sessionToken;
    const cookie = `cc_session=${createSessionForUser(userId).rawToken}`;
    const req = request('/api/embed/session', undefined, { Origin: 'null', Authorization: `Bearer ${sessionToken}`, Cookie: cookie });
    expect((await sessionRoute(req)).status).toBe(200);
    expect(await getCurrentUser()).toMatchObject({ id: userId });
    context.headers.set('origin', origin);
    expect(await getCurrentUser()).toBeNull();
    context.headers.set('authorization', 'Bearer invalid');
    expect(await getCurrentUser()).toBeNull();
    context.headers.delete('authorization');
    context.headers.set('x-campus-session', 'bearer');
    expect(await getCurrentUser()).toBeNull();
    expect((await sessionRoute(request('/api/embed/session', undefined, { Cookie: cookie }))).status).toBe(401);
    request('/api/auth/me', undefined, { Cookie: cookie, Origin: 'null' });
    expect(await getCurrentUser()).toBeNull();
    request('/api/auth/me', undefined, { Cookie: cookie });
    expect(await getCurrentUser()).toMatchObject({ id: userId });
    expect((await appLogoutRoute(request('/api/auth/logout', {}, { Cookie: cookie, Authorization: 'Bearer invalid' }))).status).toBe(401);
    expect(getUserBySessionToken(cookie.slice('cc_session='.length))?.id).toBe(userId);
  });

  it('keeps sessions across connections and upgrades existing databases without dropping Cookie sessions', () => {
    const cookie = createSessionForUser(userId).rawToken;
    const sessionToken = exchangeEmbedHandoff({ handoffCode: handoff(), requestId, verifier }, origin).sessionToken;
    resetGlobalDbForTests();
    ensureSchemaInitialized(getSqlite());
    expect(getUserBySessionToken(cookie)?.id).toBe(userId);
    expect(getEmbedSession(new Headers({ Authorization: `Bearer ${sessionToken}` }))?.user.id).toBe(userId);
    expect(getDb().select().from(embedRequests).get()!.verifierHash).not.toBe(verifier);
  });

  it('uses separate state Cookies, notifies an already signed-in popup, and rejects forged callbacks', async () => {
    const cookie = `cc_session=${createSessionForUser(userId).rawToken}`;
    const first = await startRoute(request('/auth/sealchat/start?popup=1', undefined, { Cookie: cookie }));
    const second = await startRoute(request('/auth/sealchat/start?popup=1', undefined, { Cookie: cookie }));
    const state1 = new URL(first.headers.get('location')!).searchParams.get('state')!;
    const state2 = new URL(second.headers.get('location')!).searchParams.get('state')!;
    expect(stateCookieName(state1)).not.toBe(stateCookieName(state2));
    const previous = exchanges;
    const rejected = await callbackRoute(request(`/auth/sealchat/callback?state=${state1}&code=good`));
    expect(rejected.status).toBe(302);
    expect(exchanges).toBe(previous);
    const cookies = `${stateCookieName(state1)}=${state1}; ${stateCookieName(state2)}=${state2}`;
    for (const state of [state1, state2]) {
      const callback = await callbackRoute(request(`/auth/sealchat/callback?state=${state}&code=good`, undefined, { Cookie: cookies }));
      expect(await callback.text()).toContain('"ok":true');
    }
  });

  it.each(['access_denied', 'bad-client', 'bad-intent'])('does not issue handoff on %s', async (code) => {
    const { startUrl } = prepareEmbedLogin({ requestId, verifier }, 'null');
    const start = await startRoute(request(new URL(startUrl).pathname + new URL(startUrl).search));
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const query = code === 'access_denied' ? `error=${code}` : `code=${code}`;
    const result = await callbackRoute(request(`/auth/sealchat/callback?state=${state}&${query}`, undefined,
      { Cookie: `${stateCookieName(state)}=${state}` }));
    const html = await result.text();
    expect(html).toContain('"ok":false');
    expect(html).toContain('postMessage(payload, "*")');
    expect(html).not.toContain('"handoffCode":');
    expect(getDb().select().from(embedHandoffs).all()).toHaveLength(0);
  });

  it('validates JSON, size, origin and redirect paths; exposes uncredentialed CORS on all business methods', async () => {
    expect((await prepareRoute(request('/api/embed/prepare', { requestId, verifier }, { Origin: 'https://external.example' }))).status).toBe(200);
    expect((await prepareRoute(request('/api/embed/prepare', { requestId: 'bad', verifier }))).status).toBe(400);
    expect((await prepareRoute(request('/api/embed/prepare', { requestId, verifier, padding: 'x'.repeat(9000) }))).status).toBe(400);
    for (const value of ['//evil.example/path', '/\\evil.example/path', 'https://evil.example']) expect(safeReturnPath(value)).toBe('/');
    expect(safeReturnPath('/campaigns/test?q=1')).toBe('/campaigns/test?q=1');
    const req = new NextRequest(`${origin}/api/campaigns`, { method: 'OPTIONS', headers: { Origin: 'null', 'Access-Control-Request-Method': 'PATCH' } });
    const res = middleware(req);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('null');
    expect(res.headers.get('access-control-allow-methods')).toContain('PATCH');
    expect(res.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(res.headers.has('access-control-allow-credentials')).toBe(false);
    const external = middleware(new NextRequest(`${origin}/api/embed/prepare`, { method: 'OPTIONS', headers: { Origin: 'https://external.example' } }));
    expect(external.status).toBe(204);
    expect(external.headers.get('access-control-allow-origin')).toBe('*');
    expect(external.headers.has('access-control-allow-credentials')).toBe(false);
  });
});
