import crypto from 'node:crypto';
import { and, eq, lt } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { getDb } from '@/db';
import { authStates, externalIdentities, sessions, users } from '@/db/schema';
import { generateId } from '@/lib/id';
import type { AuthUserDTO } from '@/lib/view-models';
import { AppError } from './errors';
import { publicOrigin, requestOrigin, safeReturnPath } from '@/lib/auth-policy';
import { getEmbedSession } from './embed-auth.service';

export const SESSION_COOKIE_NAME = 'cc_session';
export const STATE_COOKIE_NAME = 'cc_sc_state';
export function stateCookieName(state: string): string {
  return /^[A-Za-z0-9_-]{32}$/.test(state) ? `${STATE_COOKIE_NAME}_${state}` : STATE_COOKIE_NAME;
}

export interface SealChatIdentity {
  sub: string;
  username: string;
  nickname?: string;
  avatar?: string;
  intent: 'login' | 'bind';
  clientId: string;
  authTime?: number;
}

export function getSealChatConfig() {
  const sealchatUrl = (process.env.SEALCHAT_URL || '').replace(/\/+$/, '');
  const clientId = process.env.SEALCHAT_CLIENT_ID || '';
  const clientSecret = process.env.SEALCHAT_CLIENT_SECRET || '';
  const publicUrl = (
    process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`
  ).replace(/\/+$/, '');
  const redirectUri = `${publicUrl}/auth/sealchat/callback`;
  const secureCookie = publicUrl.startsWith('https://');
  const devMode =
    process.env.NODE_ENV !== 'production' &&
    process.env.SEALCHAT_DEV_MODE === 'true';

  return {
    sealchatUrl,
    clientId,
    clientSecret,
    publicUrl,
    redirectUri,
    secureCookie,
    configured: Boolean(sealchatUrl && clientId && clientSecret),
    devMode,
  };
}

function hashToken(raw: string): string {
  const secret = process.env.SESSION_SECRET || 'campus-chronicle-dev-session-secret';
  return crypto.createHmac('sha256', secret).update(raw).digest('hex');
}

export function createAuthState(params: {
  intent?: 'login' | 'bind';
  popup?: boolean;
  prompt?: string;
  userId?: string | null;
  redirectAfter?: string;
}): { state: string; authorizeUrl: string } {
  const cfg = getSealChatConfig();
  if (!cfg.configured) {
    throw new AppError(
      503,
      'PRECONDITION_FAILED',
      'SealChat Connect 尚未配置（缺少 SEALCHAT_URL / SEALCHAT_CLIENT_ID / SEALCHAT_CLIENT_SECRET）'
    );
  }

  const db = getDb();
  // Prune expired states
  db.delete(authStates).where(lt(authStates.expiresAt, Date.now())).run();

  const state = crypto.randomBytes(24).toString('base64url');
  const intent = params.intent === 'bind' ? 'bind' : 'login';
  const prompt = params.prompt === 'none' || params.prompt === 'consent' ? params.prompt : '';

  db.insert(authStates)
    .values({
      state,
      intent,
      popup: Boolean(params.popup),
      prompt,
      userId: params.userId ?? null,
      redirectAfter: safeReturnPath(params.redirectAfter),
      expiresAt: Date.now() + 10 * 60_000,
      createdAt: new Date().toISOString(),
    })
    .run();

  const url = new URL(`${cfg.sealchatUrl}/api/v1/connect/authorize`);
  const search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    state,
    intent,
  });
  if (prompt) search.set('prompt', prompt);
  url.search = search.toString();

  return { state, authorizeUrl: url.href };
}

export function consumeAuthState(state: string, cookieState: string | undefined) {
  const db = getDb();
  if (!state) return null;
  if (cookieState !== state) return null;
  return db.transaction((tx) => {
    const row = tx.delete(authStates).where(eq(authStates.state, state)).returning().get();
    return row && row.expiresAt > Date.now() ? row : null;
  }, { behavior: 'immediate' });
}

export async function exchangeSealChatCode(code: string): Promise<SealChatIdentity> {
  const cfg = getSealChatConfig();
  if (!cfg.configured) {
    throw new AppError(503, 'PRECONDITION_FAILED', 'SealChat Connect 未配置');
  }
  if (!code) {
    throw new AppError(400, 'VALIDATION_ERROR', '缺少授权码 code');
  }

  const response = await fetch(`${cfg.sealchatUrl}/api/v1/connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      redirect_uri: cfg.redirectUri,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<SealChatIdentity> & {
    error?: string;
  };
  if (!response.ok || typeof data.sub !== 'string' || !data.sub || typeof data.username !== 'string' || !data.username) {
    throw new AppError(
      401,
      'UNAUTHORIZED',
      data.error || `SealChat 身份兑换失败 (HTTP ${response.status})`
    );
  }
  if (data.clientId !== cfg.clientId) {
    throw new AppError(401, 'UNAUTHORIZED', 'SealChat 返回的 clientId 与本站不匹配');
  }

  return data as SealChatIdentity;
}

/**
 * Find or provision a Campus Chronicle user strictly keyed by verified SealChat `sub`.
 * Never merges by username/nickname (per sealchat-connect.md section 5.3).
 */
export function upsertUserFromSealChatIdentity(identity: SealChatIdentity): AuthUserDTO {
  const db = getDb();
  const now = new Date().toISOString();
  const displayName = (identity.nickname || identity.username || 'SealChat 用户').trim();
  const avatarUrl = identity.avatar || null;

  return db.transaction((tx) => {
    const existingExt = tx
      .select()
      .from(externalIdentities)
      .where(
        and(
          eq(externalIdentities.provider, 'sealchat'),
          eq(externalIdentities.externalId, identity.sub)
        )
      )
      .get();

    if (existingExt) {
      tx.update(externalIdentities)
        .set({
          rawProfileJson: JSON.stringify(identity),
          updatedAt: now,
        })
        .where(eq(externalIdentities.id, existingExt.id))
        .run();

      const existingUser = tx
        .select()
        .from(users)
        .where(eq(users.id, existingExt.userId))
        .get();

      if (existingUser) {
        tx.update(users)
          .set({
            displayName,
            avatarUrl: avatarUrl ?? existingUser.avatarUrl,
            updatedAt: now,
          })
          .where(eq(users.id, existingUser.id))
          .run();

        return {
          id: existingUser.id,
          username: existingUser.username,
          displayName,
          avatarUrl: avatarUrl ?? existingUser.avatarUrl,
          sealchatSub: identity.sub,
        };
      }
    }

    // Create new local user bound to this stable `sub`
    const baseUsername = identity.username.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28) || 'user';
    let candidateUsername = baseUsername;
    if (tx.select().from(users).where(eq(users.username, candidateUsername)).get()) {
      candidateUsername = `${baseUsername}_${crypto.randomBytes(3).toString('hex')}`;
    }

    const userId = generateId('usr');
    tx.insert(users)
      .values({
        id: userId,
        username: candidateUsername,
        displayName,
        avatarUrl,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    tx.insert(externalIdentities)
      .values({
        id: generateId('ext'),
        userId,
        provider: 'sealchat',
        externalId: identity.sub,
        rawProfileJson: JSON.stringify(identity),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    return {
      id: userId,
      username: candidateUsername,
      displayName,
      avatarUrl,
      sealchatSub: identity.sub,
    };
  });
}

export function createSessionForUser(userId: string): {
  rawToken: string;
  expiresAt: Date;
  maxAgeSeconds: number;
} {
  const db = getDb();
  const ttlHours = Math.max(1, Number(process.env.SESSION_TTL_HOURS || 168));
  const maxAgeSeconds = ttlHours * 3600;
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);
  const rawToken = crypto.randomBytes(32).toString('base64url');

  db.insert(sessions)
    .values({
      id: generateId('ses'),
      userId,
      tokenHash: hashToken(rawToken),
      expiresAt: expiresAt.toISOString(),
      createdAt: new Date().toISOString(),
    })
    .run();

  return { rawToken, expiresAt, maxAgeSeconds };
}

export function revokeSessionToken(rawToken: string | undefined): void {
  if (!rawToken) return;
  const db = getDb();
  db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken))).run();
}

export function getUserBySessionToken(rawToken: string | undefined): AuthUserDTO | null {
  if (!rawToken) return null;
  const db = getDb();
  const row = db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      sealchatSub: externalIdentities.externalId,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(
      externalIdentities,
      and(
        eq(externalIdentities.userId, users.id),
        eq(externalIdentities.provider, 'sealchat')
      )
    )
    .where(eq(sessions.tokenHash, hashToken(rawToken)))
    .get();

  if (!row) return null;
  if (new Date(row.expiresAt).getTime() < Date.now()) {
    db.delete(sessions).where(eq(sessions.id, row.sessionId)).run();
    return null;
  }

  return {
    id: row.userId,
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    sealchatSub: row.sealchatSub ?? null,
  };
}

export async function getCurrentUserFromCookies(): Promise<AuthUserDTO | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return getUserBySessionToken(token);
}

export async function getCurrentUser(): Promise<AuthUserDTO | null> {
  const requestHeaders = await headers();
  // An explicit Bearer request must never inherit a Cookie identity.
  if (requestHeaders.has('authorization')) return getEmbedSession(requestHeaders)?.user ?? null;
  if (requestHeaders.get('x-campus-session') === 'bearer' || requestOrigin(requestHeaders) !== publicOrigin()) return null;
  return getCurrentUserFromCookies();
}

export async function requireCurrentUser(): Promise<AuthUserDTO> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', '请先通过 SealChat 登录');
  }
  return user;
}

/**
 * Dev-only mock SealChat adapter. Strictly forbidden when NODE_ENV === 'production'.
 */
export function devLoginAsPersona(persona: {
  sub: string;
  username: string;
  nickname: string;
}): { user: AuthUserDTO; session: ReturnType<typeof createSessionForUser> } {
  const cfg = getSealChatConfig();
  if (process.env.NODE_ENV === 'production' || !cfg.devMode) {
    throw new AppError(403, 'FORBIDDEN', '开发模拟登录在生产环境或未启用 SEALCHAT_DEV_MODE 时禁止使用');
  }
  const user = upsertUserFromSealChatIdentity({
    sub: persona.sub,
    username: persona.username,
    nickname: persona.nickname,
    intent: 'login',
    clientId: 'dev_local_adapter',
    authTime: Math.floor(Date.now() / 1000),
  });
  const session = createSessionForUser(user.id);
  return { user, session };
}
