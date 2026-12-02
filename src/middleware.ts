import { NextRequest, NextResponse } from 'next/server';
import { allowedEmbedOrigin } from '@/lib/auth-policy';

export function middleware(req: NextRequest) {
  const origin = req.headers.get('origin');
  const allowed = origin !== null && allowedEmbedOrigin(origin);
  const res = req.method === 'OPTIONS'
    ? new NextResponse(null, { status: allowed ? 204 : 403 })
    : NextResponse.next();
  res.headers.set('Vary', 'Origin, RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url');
  if (req.nextUrl.pathname.startsWith('/api/')) res.headers.set('Cache-Control', 'no-store');
  if (allowed) {
    // No Allow-Credentials: cross-origin APIs require a Bearer application session.
    res.headers.set('Access-Control-Allow-Origin', req.nextUrl.pathname.startsWith('/api/embed/') ? '*' : origin);
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Campus-Session, RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url, Next-HMR-Refresh');
    res.headers.set('Access-Control-Expose-Headers', 'Vary, X-Nextjs-Stale-Time, X-Nextjs-Postponed, X-Nextjs-Rewritten-Path, X-Nextjs-Rewritten-Query, X-Nextjs-Prerender');
  }
  return res;
}

// Page shells and static chunks are public. Opaque frames also need CORS for RSC navigation.
// Authentication redirects/callback HTML are deliberately outside this matcher.
export const config = { matcher: ['/api/:path*', '/', '/login', '/campaigns/:path*', '/_next/static/:path*'] };
