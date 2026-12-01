import { NextRequest, NextResponse } from 'next/server';
import { listCampaignAuditLogs } from '@/services/audit.service';
import { requireCurrentUser } from '@/services/auth.service';
import { requireCampaignMembership } from '@/services/campaign.service';
import { toErrorResponse } from '@/services/errors';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    requireCampaignMembership(campaignId, user.id);
    const logs = listCampaignAuditLogs(campaignId);
    return NextResponse.json({ logs });
  } catch (err) {
    return toErrorResponse(err);
  }
}
