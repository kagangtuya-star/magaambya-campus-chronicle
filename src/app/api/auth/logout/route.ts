import { NextRequest, NextResponse } from 'next/server';
import {
  getSealChatConfig,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
} from '@/services/auth.service';

export async function POST(req: NextRequest) {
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
}
