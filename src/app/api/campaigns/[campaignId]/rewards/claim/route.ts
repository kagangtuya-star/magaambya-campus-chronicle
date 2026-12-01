import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { claimMilestoneReward } from '@/services/reward.service';

const ClaimSchema = z.object({
  characterId: z.string().min(1),
  trackKey: z.string().min(1),
  milestoneKey: z.string().min(1),
  rewardKey: z.string().min(1),
  selectedSlotKey: z.string().optional(),
  selectedOption: z.string().max(300).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = ClaimSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '奖励领取参数无效');
    }
    const res = claimMilestoneReward({
      campaignId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
