import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, count, eq, gt, isNull, lte } from 'drizzle-orm';
import { getDb } from '@/db';
import { embedHandoffs, embedRequests, embedSessions, externalIdentities, users } from '@/db/schema';
import { allowedEmbedOrigin, publicUrl, requestOrigin } from '@/lib/auth-policy';
import type { AuthUserDTO } from '@/lib/view-models';
import { AppError } from './errors';

export const EMBED_SESSION_SECONDS = 900;
export const EMBED_RESULT_TYPE = 'campus-chronicle.auth.result';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
type EmbedRequest = typeof embedRequests.$inferSelect;

function invalid(message = '认证交接无效或已过期'): never {
  throw new AppError(400, 'VALIDATION_ERROR', message);
}

export function embedOrigin(headers: Pick<Headers, 'get'>): string {
  const origin = requestOrigin(headers);
  if (!allowedEmbedOrigin(origin)) throw new AppError(403, 'FORBIDDEN', '不允许的嵌入来源');
  return origin;
}

function prune() {
  const db = getDb();
  const now = Date.now();
  db.delete(embedRequests).where(lte(embedRequests.expiresAt, now)).run();
  db.delete(embedHandoffs).where(lte(embedHandoffs.expiresAt, now)).run();
  db.delete(embedSessions).where(lte(embedSessions.expiresAt, now)).run();
}

function checkCapacity(table: typeof embedRequests | typeof embedHandoffs | typeof embedSessions) {
  if (getDb().select({ total: count() }).from(table).get()!.total >= 1000) {
    throw new AppError(429, 'RATE_LIMITED', '认证请求过多，请稍后重试');
  }
}

export function prepareEmbedLogin(input: Record<string, unknown>, origin: string) {
  const { requestId, verifier } = input;
  if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId) ||
      typeof verifier !== 'string' || !/^[a-f0-9]{64}$/.test(verifier)) invalid('无效的请求 ID 或校验凭据');
  if (!allowedEmbedOrigin(origin)) throw new AppError(403, 'FORBIDDEN', '不允许的嵌入来源');
  prune();
  return getDb().transaction((tx) => {
    checkCapacity(embedRequests);
    const prepareId = newToken();
    tx.insert(embedRequests).values({
      prepareHash: digest(prepareId), requestId, verifierHash: digest(verifier), origin,
      expiresAt: Date.now() + 600_000,
    }).run();
    return { startUrl: `${publicUrl()}/auth/sealchat/start?popup=1&flow=${prepareId}` };
  }, { behavior: 'immediate' });
}

// Called in the same transaction as creation of the SealChat auth state.
export function startEmbedLogin(prepareId: string, state: string): EmbedRequest {
  if (!/^[A-Za-z0-9_-]{43}$/.test(prepareId)) invalid();
  const entry = getDb().update(embedRequests).set({ authState: state }).where(and(
    eq(embedRequests.prepareHash, digest(prepareId)), isNull(embedRequests.authState),
    gt(embedRequests.expiresAt, Date.now()),
  )).returning().get();
  if (!entry) invalid();
  return entry;
}

export function embedRequestForState(state: string): EmbedRequest | undefined {
  return getDb().select().from(embedRequests).where(eq(embedRequests.authState, state)).get();
}

export function createEmbedHandoff(entry: EmbedRequest, userId: string): string {
  if (entry.expiresAt <= Date.now()) invalid();
  prune();
  checkCapacity(embedHandoffs);
  const code = newToken();
  getDb().insert(embedHandoffs).values({
    codeHash: digest(code), requestId: entry.requestId, verifierHash: entry.verifierHash,
    origin: entry.origin, userId, expiresAt: Date.now() + 60_000,
  }).run();
  return code;
}

export function exchangeEmbedHandoff(input: Record<string, unknown>, origin: string) {
  const { handoffCode, requestId, verifier } = input;
  if (typeof handoffCode !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(handoffCode) ||
      typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId) ||
      typeof verifier !== 'string' || !/^[a-f0-9]{64}$/.test(verifier)) invalid();
  return getDb().transaction((tx) => {
    const key = digest(handoffCode);
    const entry = tx.select().from(embedHandoffs).where(eq(embedHandoffs.codeHash, key)).get();
    if (!entry || entry.expiresAt <= Date.now() || entry.origin !== origin || entry.requestId !== requestId ||
        !timingSafeEqual(Buffer.from(entry.verifierHash, 'hex'), Buffer.from(digest(verifier), 'hex'))) invalid();
    prune();
    checkCapacity(embedSessions);
    tx.delete(embedHandoffs).where(eq(embedHandoffs.codeHash, key)).run();
    const sessionToken = newToken();
    tx.insert(embedSessions).values({
      tokenHash: digest(sessionToken), userId: entry.userId, origin,
      expiresAt: Date.now() + EMBED_SESSION_SECONDS * 1000,
    }).run();
    return { sessionToken, expiresIn: EMBED_SESSION_SECONDS };
  }, { behavior: 'immediate' });
}

export function getEmbedSession(headers: Pick<Headers, 'get'>): { user: AuthUserDTO; expiresAt: string; tokenHash: string } | null {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(headers.get('authorization') || '')?.[1];
  if (!token) return null;
  const origin = requestOrigin(headers);
  if (!allowedEmbedOrigin(origin)) return null;
  const tokenHash = digest(token);
  const row = getDb().select({
    id: users.id, username: users.username, displayName: users.displayName,
    avatarUrl: users.avatarUrl, sealchatSub: externalIdentities.externalId, expiresAt: embedSessions.expiresAt,
  }).from(embedSessions).innerJoin(users, eq(users.id, embedSessions.userId)).leftJoin(externalIdentities,
    and(eq(externalIdentities.userId, users.id), eq(externalIdentities.provider, 'sealchat')),
  ).where(and(eq(embedSessions.tokenHash, tokenHash), eq(embedSessions.origin, origin),
    gt(embedSessions.expiresAt, Date.now()))).get();
  if (!row) return null;
  const { expiresAt, ...user } = row;
  return { user, expiresAt: new Date(expiresAt).toISOString(), tokenHash };
}

export function requireEmbedSession(headers: Pick<Headers, 'get'>) {
  const session = getEmbedSession(headers);
  if (!session) throw new AppError(401, 'UNAUTHORIZED', '应用会话无效或已过期，请重新认证');
  return session;
}

export function logoutEmbedSession(headers: Pick<Headers, 'get'>) {
  const session = requireEmbedSession(headers);
  getDb().delete(embedSessions).where(eq(embedSessions.tokenHash, session.tokenHash)).run();
}

export async function readEmbedBody(req: Request): Promise<Record<string, unknown>> {
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') invalid('需要 application/json');
  const reader = req.body?.getReader();
  if (!reader) invalid('缺少请求体');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); invalid('请求体过大'); }
      chunks.push(value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('无效的 JSON 对象');
    return body as Record<string, unknown>;
  } catch (error) {
    if (error instanceof AppError) throw error;
    invalid('无效的 JSON 请求体');
  } finally {
    reader.releaseLock();
  }
}
