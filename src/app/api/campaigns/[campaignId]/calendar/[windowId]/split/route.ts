import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { splitVacationWindow } from '@/services/calendar.service';
import { toErrorResponse } from '@/services/errors';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ campaignId: string; windowId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, windowId } = await context.params;
    const res = splitVacationWindow({ campaignId, windowId, actorUserId: user.id });
    return NextResponse.json(res);
  } catch (err) {
    return toErrorResponse(err);
  }
}
