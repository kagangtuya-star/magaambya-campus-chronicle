import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { activateTimeWindow } from '@/services/calendar.service';
import { toErrorResponse } from '@/services/errors';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ campaignId: string; windowId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, windowId } = await context.params;
    activateTimeWindow({ campaignId, windowId, actorUserId: user.id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
