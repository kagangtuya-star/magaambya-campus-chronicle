import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { toErrorResponse } from '@/services/errors';
import { previewCampaignRuleUpgrade } from '@/services/rulepack.service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const body = await req.json();
    const report = previewCampaignRuleUpgrade({
      campaignId,
      actorUserId: user.id,
      nextConfigRaw: body.rulePack ?? body,
    });
    return NextResponse.json({ report });
  } catch (err) {
    return toErrorResponse(err);
  }
}
