import { NextRequest, NextResponse } from 'next/server';
import {
  consumeAuthState,
  createSessionForUser,
  exchangeSealChatCode,
  getSealChatConfig,
  SESSION_COOKIE_NAME,
  stateCookieName,
  upsertUserFromSealChatIdentity,
} from '@/services/auth.service';
import { createEmbedHandoff, embedRequestForState, EMBED_RESULT_TYPE } from '@/services/embed-auth.service';

function finishResponse(params: {
  popup: boolean;
  ok: boolean;
  message: string;
  redirectTo: string;
  sessionCookie?: { value: string; maxAge: number };
  state: string;
  embed?: ReturnType<typeof embedRequestForState>;
  handoffCode?: string;
}) {
  const cfg = getSealChatConfig();
  const clearStateOpts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cfg.secureCookie,
    path: '/',
    maxAge: 0,
  };

  if (params.popup) {
    const safePayload = JSON.stringify({
      type: params.embed ? EMBED_RESULT_TYPE : 'sealchat-connect',
      requestId: params.embed?.requestId,
      handoffCode: params.handoffCode,
      ok: params.ok,
      message: params.message,
      redirectTo: params.redirectTo,
    }).replace(/</g, '\\u003c');

    const targetOrigin = JSON.stringify(params.embed?.origin === 'null' ? '*' : params.embed?.origin || new URL(cfg.publicUrl).origin);
    const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>SealChat 认证</title>
<body style="font-family:system-ui,sans-serif;padding:24px;background:#10211b;color:#f4efe6">
<p>${params.message.replace(/[&<>"']/g, '')}</p>
<script>
  const payload = ${safePayload};
  if (window.opener) {
    window.opener.postMessage(payload, ${targetOrigin});
    window.close();
  } else {
    ${params.embed ? '' : "location.replace(payload.ok ? payload.redirectTo : '/login?error=' + encodeURIComponent(payload.message));"}
  }
</script></body></html>`;

    const res = new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Opener-Policy': 'unsafe-none',
      },
    });
    res.cookies.set(stateCookieName(params.state), '', clearStateOpts);
    if (params.sessionCookie) {
      res.cookies.set(SESSION_COOKIE_NAME, params.sessionCookie.value, {
        httpOnly: true,
        sameSite: 'lax',
        secure: cfg.secureCookie,
        path: '/',
        maxAge: params.sessionCookie.maxAge,
      });
    }
    return res;
  }

  const dest = params.ok
    ? new URL(params.redirectTo, cfg.publicUrl)
    : new URL(`/login?error=${encodeURIComponent(params.message)}`, cfg.publicUrl);
  const res = NextResponse.redirect(dest, 302);
  res.headers.set('Cache-Control', 'no-store');
  res.cookies.set(stateCookieName(params.state), '', clearStateOpts);
  if (params.sessionCookie) {
    res.cookies.set(SESSION_COOKIE_NAME, params.sessionCookie.value, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cfg.secureCookie,
      path: '/',
      maxAge: params.sessionCookie.maxAge,
    });
  }
  return res;
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const state = url.searchParams.get('state') || '';
  const cookieState = req.cookies.get(stateCookieName(state))?.value;
  const embed = embedRequestForState(state);
  const flow = consumeAuthState(state, cookieState);
  const finish = (params: Omit<Parameters<typeof finishResponse>[0], 'state' | 'embed'>) =>
    finishResponse({ ...params, state, embed, popup: Boolean(embed) || params.popup });

  if (!flow) {
    return finish({
      popup: false,
      ok: false,
      message: '登录状态校验失败或已过期，请重新发起 SealChat 登录',
      redirectTo: '/login',
    });
  }

  const error = url.searchParams.get('error');
  if (error) {
    if (flow.prompt === 'none') {
      return finish({
        popup: flow.popup,
        ok: false,
        message: '',
        redirectTo: '/login',
      });
    }
    return finish({
      popup: flow.popup,
      ok: false,
      message: error === 'access_denied' ? '已取消 SealChat 授权' : `SealChat 返回错误：${error}`,
      redirectTo: '/login',
    });
  }

  const code = url.searchParams.get('code') || '';
  try {
    const identity = await exchangeSealChatCode(code);
    if (identity.intent !== flow.intent) {
      return finish({
        popup: flow.popup,
        ok: false,
        message: '授权意图与发起请求不匹配',
        redirectTo: '/login',
      });
    }

    const user = upsertUserFromSealChatIdentity(identity);
    if (embed) {
      return finish({ popup: true, ok: true, message: '认证成功，请兑换应用会话', redirectTo: '/',
        handoffCode: createEmbedHandoff(embed, user.id) });
    }
    const session = createSessionForUser(user.id);

    return finish({
      popup: flow.popup,
      ok: true,
      message: `欢迎，${user.displayName}`,
      redirectTo: flow.redirectAfter || '/',
      sessionCookie: {
        value: session.rawToken,
        maxAge: session.maxAgeSeconds,
      },
    });
  } catch (err) {
    return finish({
      popup: flow.popup,
      ok: false,
      message: err instanceof Error ? err.message : 'SealChat 身份兑换失败',
      redirectTo: '/login',
    });
  }
}
