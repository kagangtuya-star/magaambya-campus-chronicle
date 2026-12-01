import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { deleteCampaign, updateCampaign } from '@/services/campaign.service';
import { getCampaignWorkspace } from '@/services/character.service';
import { AppError, toErrorResponse } from '@/services/errors';

const PatchCampaignSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(1000).optional(),
  status: z.enum(['active', 'archived']).optional(),
  currentStage: z.number().int().min(1).max(20).optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const characterId = req.nextUrl.searchParams.get('characterId') || undefined;
    const workspace = getCampaignWorkspace(campaignId, user, characterId);
    return NextResponse.json(workspace);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = PatchCampaignSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '战役更新参数无效', parsed.error.issues);
    }
    updateCampaign(campaignId, user.id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    deleteCampaign(campaignId, user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
