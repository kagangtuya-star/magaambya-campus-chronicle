import { NextRequest, NextResponse } from 'next/server';
import {
  getSealChatConfig,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
} from '@/services/auth.service';
import { logoutEmbedSession } from '@/services/embed-auth.service';
import { publicOrigin, requestOrigin } from '@/lib/auth-policy';
import { AppError, toErrorResponse } from '@/services/errors';

export async function POST(req: NextRequest) {
  try {
    if (req.headers.has('authorization') || req.headers.get('x-campus-session') === 'bearer') {
      logoutEmbedSession(req.headers);
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (requestOrigin(req.headers) !== publicOrigin()) throw new AppError(403, 'FORBIDDEN', '不允许的注销来源');
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    revokeSessionToken(rawToken);
    const cfg = getSealChatConfig();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: cfg.secureCookie,
      path: '/',
      maxAge: 0,
    });
    return res;
  } catch (error) {
    return toErrorResponse(error);
  }
}
