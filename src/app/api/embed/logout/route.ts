import { NextResponse } from 'next/server';
import { logoutEmbedSession } from '@/services/embed-auth.service';
import { toErrorResponse } from '@/services/errors';

export async function POST(req: Request) {
  try {
    logoutEmbedSession(req.headers);
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return toErrorResponse(error); }
}
