import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { addOrUpdateCampaignMember } from '@/services/campaign.service';
import { AppError, toErrorResponse } from '@/services/errors';

const MemberSchema = z.object({
  username: z.string().min(1),
  role: z.enum(['gm', 'player']),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = MemberSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '成员参数无效');
    }
    addOrUpdateCampaignMember(campaignId, user.id, parsed.data.username, parsed.data.role);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
