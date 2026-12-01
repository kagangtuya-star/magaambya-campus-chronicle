import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  devLoginAsPersona,
  getSealChatConfig,
  SESSION_COOKIE_NAME,
} from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';

const DevLoginSchema = z.object({
  sub: z.string().min(2).max(120),
  username: z.string().min(2).max(40),
  nickname: z.string().min(1).max(60),
});

export async function POST(req: NextRequest) {
  try {
    const cfg = getSealChatConfig();
    if (process.env.NODE_ENV === 'production' || !cfg.devMode) {
      throw new AppError(403, 'FORBIDDEN', '开发模拟登录在生产环境已被禁用');
    }

    const body = await req.json();
    const parsed = DevLoginSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '无效的开发登录参数');
    }

    const { user, session } = devLoginAsPersona(parsed.data);
    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE_NAME, session.rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cfg.secureCookie,
      path: '/',
      maxAge: session.maxAgeSeconds,
    });
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
