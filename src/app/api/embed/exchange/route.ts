import { NextResponse } from 'next/server';
import { embedOrigin, exchangeEmbedHandoff, readEmbedBody } from '@/services/embed-auth.service';
import { toErrorResponse } from '@/services/errors';

export async function POST(req: Request) {
  try {
    const origin = embedOrigin(req.headers);
    return NextResponse.json(exchangeEmbedHandoff(await readEmbedBody(req), origin), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return toErrorResponse(error); }
}
