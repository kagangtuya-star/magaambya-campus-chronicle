import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { executeCharacterAction } from '@/services/action.service';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';

const ActionSchema = z.object({
  characterId: z.string().min(1),
  timeWindowId: z.string().min(1),
  actionKey: z.string().min(1),
  targetId: z.string().optional(),
  note: z.string().max(500).optional(),
  idempotencyKey: z.string().min(4).max(120),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = ActionSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '行动参数无效', parsed.error.issues);
    }
    const result = executeCharacterAction({
      campaignId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(result, { status: result.deduplicated ? 200 : 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
