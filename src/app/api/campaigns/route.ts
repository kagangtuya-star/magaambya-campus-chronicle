import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { createCampaign, listUserCampaigns } from '@/services/campaign.service';
import { AppError, toErrorResponse } from '@/services/errors';

const CreateCampaignSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
  rulePackSlug: z.string().min(1).optional(),
  variantKey: z.string().min(1).optional(),
  customRulePack: z.any().optional(),
});

export async function GET() {
  try {
    const user = await requireCurrentUser();
    const campaigns = listUserCampaigns(user.id);
    return NextResponse.json({ campaigns });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const body = await req.json();
    const parsed = CreateCampaignSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '战役参数无效', parsed.error.issues);
    }
    const campaign = createCampaign({
      userId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ campaign }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
