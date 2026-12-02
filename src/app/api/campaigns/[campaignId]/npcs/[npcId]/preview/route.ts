import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { previewNpcUpdate } from '@/services/npc-config.service';
import { toErrorResponse } from '@/services/errors';

export async function POST(req: NextRequest, context: { params: Promise<{ campaignId: string; npcId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, npcId } = await context.params;
    const report = previewNpcUpdate(campaignId, npcId, user.id, await req.json());
    return NextResponse.json({ report });
  } catch (error) {
    return toErrorResponse(error);
  }
}
