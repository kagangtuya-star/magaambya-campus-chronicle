import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { spendCharacterResource } from '@/services/resource.service';

const SpendSchema = z.object({
  resourceKey: z.string().min(1),
  amount: z.number().int().min(1),
  note: z.string().max(300).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; characterId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, characterId } = await context.params;
    const parsed = SpendSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '资源消耗参数无效');
    }
    const pool = spendCharacterResource({
      campaignId,
      characterId,
      userId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ pool });
  } catch (err) {
    return toErrorResponse(err);
  }
}
