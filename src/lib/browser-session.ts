type Session = { token: string; expiresAt: number; serviceUrl: string };
let session: Session | null = null;
let bearerMode = false;
let generation = 0;

export function isBearerMode(): boolean {
  return typeof window !== 'undefined' && (bearerMode || window.top !== window.self ||
    new URLSearchParams(window.location.search).get('embed') === '1');
}

export function useBearerMode() { bearerMode = true; }

function serviceOrigin(value: string) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('无效的应用地址');
  return url.origin;
}

function storage() {
  try {
    if (!isBearerMode() || window.origin === 'null' || !/^https?:$/.test(window.location.protocol)) return;
    return { store: window.sessionStorage, key: `campus-chronicle:embed:v1:${window.location.origin}` };
  } catch { return; }
}

function valid(value: Session | null): value is Session {
  return !!value && typeof value.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value.token) &&
    Number.isSafeInteger(value.expiresAt) && value.expiresAt > Date.now() &&
    typeof value.serviceUrl === 'string' && serviceOrigin(value.serviceUrl) === value.serviceUrl;
}

export function setBrowserSession(token: string, expiresAt: number, serviceUrl: string) {
  if (typeof window === 'undefined') throw new Error('应用会话需要浏览器环境');
  const next = { token, expiresAt, serviceUrl: serviceOrigin(serviceUrl) };
  if (!valid(next)) throw new Error('无效的应用会话');
  useBearerMode();
  generation++;
  session = next;
  const slot = storage();
  try { slot?.store.setItem(slot.key, JSON.stringify(next)); } catch { /* memory only */ }
}

export function clearBrowserSession(expectedToken?: string) {
  if (expectedToken && session?.token !== expectedToken) return;
  generation++;
  session = null;
  const slot = storage();
  try {
    if (slot && (!expectedToken || JSON.parse(slot.store.getItem(slot.key) || 'null')?.token === expectedToken))
      slot.store.removeItem(slot.key);
  } catch { /* storage may be unavailable */ }
}

export function browserToken(): string | undefined {
  if (typeof window === 'undefined') return;
  if (session && session.expiresAt <= Date.now()) clearBrowserSession(session.token);
  return session?.token;
}

export function applicationUrl(path: string): URL {
  if (typeof window === 'undefined') throw new Error('浏览器请求缺少应用地址');
  return new URL(path, session?.serviceUrl ?? window.location.href);
}

export async function restoreBrowserSession(signal: AbortSignal) {
  if (!isBearerMode()) return;
  useBearerMode();
  if (browserToken()) return;
  const slot = storage();
  if (!slot) return;
  let raw: string | null;
  try { raw = slot.store.getItem(slot.key); } catch { return; }
  if (!raw) return;
  const version = generation;
  const current = () => {
    try { return !signal.aborted && version === generation && slot.store.getItem(slot.key) === raw; }
    catch { return false; }
  };
  const discard = () => {
    try { if (current()) slot.store.removeItem(slot.key); } catch { /* storage may be unavailable */ }
  };
  let saved: Session;
  try {
    saved = JSON.parse(raw);
    if (!valid(saved)) { discard(); return; }
  } catch { discard(); return; }
  const options = { credentials: 'omit', cache: 'no-store', redirect: 'error', signal } as const;
  // The stored destination is untrusted. Ask this installation before sending a credential.
  const config = await fetch(new URL('/api/auth/config', window.location.href), options);
  if (!config.ok) throw new Error('无法读取认证配置');
  if ((await config.json()).authConfig?.serviceOrigin !== saved.serviceUrl) { discard(); return; }
  if (!current()) return;
  const response = await fetch(new URL('/api/embed/session', saved.serviceUrl), {
    ...options, headers: { Authorization: `Bearer ${saved.token}`, 'X-Campus-Session': 'bearer' },
  });
  if (response.status === 401) { discard(); return; }
  if (!response.ok) throw new Error('暂时无法验证应用会话');
  const expiresAt = Date.parse((await response.json()).expiresAt);
  if (!current()) return;
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) { discard(); return; }
  setBrowserSession(saved.token, expiresAt, saved.serviceUrl);
}
