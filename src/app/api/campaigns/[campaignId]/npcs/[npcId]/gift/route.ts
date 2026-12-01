import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { recordNpcGiftForVolume } from '@/services/npc.service';

const GiftSchema = z.object({ characterId: z.string().min(1) });

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; npcId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, npcId } = await context.params;
    const parsed = GiftSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '缺少 characterId');
    }
    recordNpcGiftForVolume({
      campaignId,
      npcId,
      characterId: parsed.data.characterId,
      actorUserId: user.id,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
