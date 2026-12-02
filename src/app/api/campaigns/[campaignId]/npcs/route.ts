import { NextRequest, NextResponse } from 'next/server';
import { CreateNpcSchema } from '@/lib/npc-input';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { createNpc } from '@/services/npc.service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = CreateNpcSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'NPC 参数无效', parsed.error.issues);
    }
    const npc = createNpc({
      campaignId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ npc }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
