import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { createCharacter } from '@/services/character.service';
import { AppError, toErrorResponse } from '@/services/errors';

const CreateCharacterSchema = z.object({
  name: z.string().min(1).max(80),
  level: z.number().int().min(1).max(20).optional(),
  ancestryClass: z.string().max(120).optional(),
  title: z.string().max(80).optional(),
  dormitoryKey: z.string().nullable().optional(),
  ownerUserId: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  notes: z.string().max(2000).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ campaignId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId } = await context.params;
    const parsed = CreateCharacterSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', '角色参数无效', parsed.error.issues);
    }
    const character = createCharacter({
      campaignId,
      actorUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ character }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
