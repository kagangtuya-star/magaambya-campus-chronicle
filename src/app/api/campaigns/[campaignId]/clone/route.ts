import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { cloneCampaign } from '@/services/campaign.service';
import { toErrorResponse } from '@/services/errors';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const body = await req.json().catch(() => ({}));
    const campaign = cloneCampaign(campaignId, user.id, body.name);
    return NextResponse.json({ campaign }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
