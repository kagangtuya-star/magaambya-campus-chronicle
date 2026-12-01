import { NextRequest, NextResponse } from 'next/server';
import {
  createAuthState,
  getCurrentUserFromCookies,
  getSealChatConfig,
  STATE_COOKIE_NAME,
} from '@/services/auth.service';
import { toErrorResponse } from '@/services/errors';

export async function GET(req: NextRequest) {
  try {
    const url = req.nextUrl;
    const popup = url.searchParams.get('popup') === '1';
    const prompt = url.searchParams.get('prompt') || '';
    const redirectAfter = url.searchParams.get('next') || '/';
    const user = await getCurrentUserFromCookies();

    if (user) {
      return NextResponse.redirect(new URL(redirectAfter, getSealChatConfig().publicUrl));
    }

    const { state, authorizeUrl } = createAuthState({
      intent: 'login',
      popup,
      prompt,
      redirectAfter,
    });

    const cfg = getSealChatConfig();
    const res = NextResponse.redirect(authorizeUrl, 302);
    res.headers.set('Cache-Control', 'no-store');
    res.cookies.set(STATE_COOKIE_NAME, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cfg.secureCookie,
      path: '/',
      maxAge: 600,
    });
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
