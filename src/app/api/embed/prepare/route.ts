import { NextResponse } from 'next/server';
import { getSealChatConfig } from '@/services/auth.service';
import { embedOrigin, prepareEmbedLogin, readEmbedBody } from '@/services/embed-auth.service';
import { AppError, toErrorResponse } from '@/services/errors';

export async function POST(req: Request) {
  try {
    const origin = embedOrigin(req.headers);
    if (!getSealChatConfig().configured) throw new AppError(503, 'PRECONDITION_FAILED', 'SealChat Connect 未配置');
    return NextResponse.json(prepareEmbedLogin(await readEmbedBody(req), origin), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return toErrorResponse(error); }
}
