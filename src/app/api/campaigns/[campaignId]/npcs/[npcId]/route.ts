import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { toErrorResponse } from '@/services/errors';
import { deleteNpc, updateNpc } from '@/services/npc.service';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; npcId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, npcId } = await context.params;
    const body = await req.json();
    const result = updateNpc(campaignId, npcId, user.id, body);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ campaignId: string; npcId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, npcId } = await context.params;
    deleteNpc(campaignId, npcId, user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
