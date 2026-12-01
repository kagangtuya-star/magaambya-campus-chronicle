import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { createResearchProject } from '@/services/research.service';

const CreateProjectSchema = z.object({
  creatorCharacterId: z.string().optional(),
  name: z.string().min(1).max(120),
  branchKey: z.string().min(1),
  scaleKey: z.string().min(1),
  targetProgress: z.number().int().min(1).max(500),
  outcomeType: z.enum(['spell', 'feat', 'item', 'custom']),
  outcomeSummary: z.string().max(500).default(''),
  specDetails: z.string().max(3000).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = CreateProjectSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '研究项目参数无效', parsed.error.issues);
    }
    const res = createResearchProject({
      campaignId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
