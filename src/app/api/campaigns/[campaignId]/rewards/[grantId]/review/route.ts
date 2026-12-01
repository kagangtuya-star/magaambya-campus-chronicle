import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { gmReviewRewardGrant } from '@/services/reward.service';

const ReviewSchema = z.object({
  approve: z.boolean(),
  reason: z.string().max(300).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; grantId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, grantId } = await context.params;
    const parsed = ReviewSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '审批参数无效');
    }
    const res = gmReviewRewardGrant({
      campaignId,
      grantId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(res);
  } catch (err) {
    return toErrorResponse(err);
  }
}
