import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { updateResearchProjectStatus } from '@/services/research.service';

const StatusSchema = z.object({
  status: z.enum(['draft', 'pending_approval', 'active', 'completed', 'archived']),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; projectId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, projectId } = await context.params;
    const parsed = StatusSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '状态值无效');
    }
    updateResearchProjectStatus({
      campaignId,
      projectId,
      status: parsed.data.status,
      actorUserId: user.id,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
