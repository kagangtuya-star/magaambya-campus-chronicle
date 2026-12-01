import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { toggleDormBonusFlag } from '@/services/character.service';
import { AppError, toErrorResponse } from '@/services/errors';

const Schema = z.object({ windowId: z.string().min(1) });

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; characterId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, characterId } = await context.params;
    const parsed = Schema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '缺少 windowId');
    }
    const used = toggleDormBonusFlag(campaignId, characterId, user.id, parsed.data.windowId);
    return NextResponse.json({ used });
  } catch (err) {
    return toErrorResponse(err);
  }
}
