import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCurrentUser } from '@/services/auth.service';
import { AppError, toErrorResponse } from '@/services/errors';
import { createNpc } from '@/services/npc.service';

const CreateNpcSchema = z.object({
  name: z.string().min(1).max(80),
  title: z.string().max(100).optional(),
  organization: z.string().max(100).optional(),
  themeKey: z.string().nullable().optional(),
  loreTopic: z.string().max(120).optional(),
  bio: z.string().max(2000).optional(),
  avatarUrl: z.string().nullable().optional(),
  portraitUrl: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  visible: z.boolean().optional(),
  contactable: z.boolean().optional(),
  contactNote: z.string().max(300).optional(),
  customFields: z.record(z.string(), z.string()).optional(),
  customTrackConfig: z.any().optional(),
});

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
