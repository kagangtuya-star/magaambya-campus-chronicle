import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { gmCorrectAction } from '@/services/action.service';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';

const CorrectSchema = z.object({ reason: z.string().min(1).max(300) });

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; actionId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, actionId } = await context.params;
    const parsed = CorrectSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '必须填写修正原因');
    }
    const res = gmCorrectAction({
      campaignId,
      actionId,
      reason: parsed.data.reason,
      actorUserId: user.id,
    });
    return NextResponse.json(res);
  } catch (err) {
    return toErrorResponse(err);
  }
}
