import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { updateCharacter } from '@/services/character.service';
import { AppError, toErrorResponse } from '@/services/errors';

const PatchCharacterSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  title: z.string().max(80).optional(),
  level: z.number().int().min(1).max(20).optional(),
  ancestryClass: z.string().max(120).optional(),
  dormitoryKey: z.string().nullable().optional(),
  ownerUserId: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  notes: z.string().max(2000).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string; characterId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, characterId } = await context.params;
    const parsed = PatchCharacterSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '角色更新参数无效');
    }
    updateCharacter(campaignId, characterId, user.id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
