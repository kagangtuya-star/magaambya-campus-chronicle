import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { toErrorResponse } from '@/services/errors';
import { applyCampaignRuleUpgrade } from '@/services/rulepack.service';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const body = await req.json();
    const result = applyCampaignRuleUpgrade({
      campaignId,
      actorUserId: user.id,
      nextConfigRaw: body.rulePack ?? body,
      summary: body.summary,
    });
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
