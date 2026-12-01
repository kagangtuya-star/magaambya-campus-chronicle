import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { claimResearchOutcome } from '@/services/research.service';

const ClaimSchema = z.object({ characterId: z.string().min(1) });

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; projectId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, projectId } = await context.params;
    const parsed = ClaimSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '缺少 characterId');
    }
    const res = claimResearchOutcome({
      campaignId,
      projectId,
      characterId: parsed.data.characterId,
      actorUserId: user.id,
    });
    return NextResponse.json(res);
  } catch (err) {
    return toErrorResponse(err);
  }
}
