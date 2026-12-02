// Browser memory only. Never persist credentials or share them through server globals.
let bearerMode = false;
let session: { token: string; expiresAt: number; serviceUrl?: string } | null = null;

export function isBearerMode(): boolean {
  if (typeof window === 'undefined') return false;
  return bearerMode || window.top !== window.self || new URLSearchParams(window.location.search).get('embed') === '1';
}

export function useBearerMode() { bearerMode = true; }

export function setBrowserSession(token: string, expiresIn: number, serviceUrl?: string) {
  if (typeof window === 'undefined') throw new Error('应用会话只能保存在浏览器内存中');
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !Number.isFinite(expiresIn) || expiresIn <= 0) throw new Error('无效的应用会话');
  bearerMode = true;
  session = { token, expiresAt: Date.now() + expiresIn * 1000, serviceUrl };
}

export function browserToken(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  if (session && session.expiresAt <= Date.now()) session = null;
  return session?.token;
}

export function clearBrowserSession(expectedToken?: string) {
  if (!expectedToken || session?.token === expectedToken) session = null;
}

export function applicationUrl(path: string): URL {
  if (typeof window === 'undefined') throw new Error('浏览器请求缺少应用地址');
  return new URL(path, session?.serviceUrl ?? window.location.href);
}
