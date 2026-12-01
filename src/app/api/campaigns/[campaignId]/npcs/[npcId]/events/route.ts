import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { setCharacterStoryEventCompletion } from '@/services/npc.service';

const EventSchema = z.object({
  characterId: z.string().min(1),
  eventKey: z.string().min(1),
  completed: z.boolean(),
  note: z.string().max(300).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; npcId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, npcId } = await context.params;
    const parsed = EventSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '剧情事件参数无效');
    }
    setCharacterStoryEventCompletion({
      campaignId,
      npcId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
