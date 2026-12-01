import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { gmAdjustTrackProgress } from '@/services/action.service';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';

const AdjustSchema = z.object({
  characterId: z.string().min(1),
  trackKey: z.string().min(1),
  delta: z.number().int(),
  reason: z.string().min(1).max(300),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = AdjustSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '进度调整参数无效');
    }
    const res = gmAdjustTrackProgress({
      campaignId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(res);
  } catch (err) {
    return toErrorResponse(err);
  }
}
