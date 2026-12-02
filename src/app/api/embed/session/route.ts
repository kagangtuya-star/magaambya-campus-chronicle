import { NextResponse } from 'next/server';
import { requireEmbedSession } from '@/services/embed-auth.service';
import { toErrorResponse } from '@/services/errors';

export async function GET(req: Request) {
  try {
    const { user, expiresAt } = requireEmbedSession(req.headers);
    return NextResponse.json({ user, expiresAt }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return toErrorResponse(error); }
}
