import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { invokeCharacterAbility } from '@/services/ability.service';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';

const InvokeSchema = z.object({
  characterId: z.string().min(1),
  abilityKey: z.string().min(1),
  npcId: z.string().optional(),
  useEnhanced: z.boolean().optional(),
  note: z.string().max(300).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = InvokeSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '能力调用参数无效');
    }
    const res = invokeCharacterAbility({
      campaignId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(res);
  } catch (err) {
    return toErrorResponse(err);
  }
}
