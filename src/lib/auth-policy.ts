// Shared by the Node authentication services and the Edge CORS middleware.
export function publicUrl(): string {
  // Prefer an application-specific value over generic variables inherited from other sites.
  return (process.env.CAMPUS_PUBLIC_URL || process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).trim().replace(/\/+$/, '');
}

export function publicOrigin(): string {
  return new URL(publicUrl()).origin;
}

export function allowedEmbedOrigin(origin: string): boolean {
  if (origin === 'null') return true;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === origin;
  } catch {
    return false;
  }
}

export function requestOrigin(headers: Pick<Headers, 'get'>): string {
  // Same-origin GET fetches may omit Origin. The literal "null" must stay distinct.
  return headers.get('origin') ?? (headers.get('sec-fetch-site') === 'cross-site' ? '' : publicOrigin());
}

export function safeReturnPath(value?: string | null): string {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  const url = new URL(value, publicUrl());
  return url.origin === publicOrigin() ? `${url.pathname}${url.search}${url.hash}` : '/';
}
