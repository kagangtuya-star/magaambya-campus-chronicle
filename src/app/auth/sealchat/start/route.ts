import { NextRequest, NextResponse } from 'next/server';
import {
  createAuthState,
  getCurrentUserFromCookies,
  getSealChatConfig,
  stateCookieName,
} from '@/services/auth.service';
import { toErrorResponse } from '@/services/errors';
import { getDb } from '@/db';
import { authStates } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { startEmbedLogin } from '@/services/embed-auth.service';
import { safeReturnPath } from '@/lib/auth-policy';

export async function GET(req: NextRequest) {
  try {
    const url = req.nextUrl;
    const popup = url.searchParams.get('popup') === '1';
    const prompt = url.searchParams.get('prompt') || '';
    const redirectAfter = safeReturnPath(url.searchParams.get('next'));
    const prepareId = url.searchParams.get('flow');
    const user = await getCurrentUserFromCookies();

    if (user && !prepareId && !popup) {
      return NextResponse.redirect(new URL(redirectAfter, getSealChatConfig().publicUrl));
    }

    const { state, authorizeUrl } = getDb().transaction(() => {
      const flow = createAuthState({ intent: 'login', popup: popup || Boolean(prepareId), prompt, redirectAfter });
      if (prepareId) {
        const prepared = startEmbedLogin(prepareId, flow.state);
        // A pruned/expired preparation must never downgrade into a Cookie callback.
        getDb().update(authStates).set({ expiresAt: prepared.expiresAt }).where(eq(authStates.state, flow.state)).run();
      }
      return flow;
    }, { behavior: 'immediate' });

    const cfg = getSealChatConfig();
    const res = NextResponse.redirect(authorizeUrl, 302);
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none');
    res.cookies.set(stateCookieName(state), state, {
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
