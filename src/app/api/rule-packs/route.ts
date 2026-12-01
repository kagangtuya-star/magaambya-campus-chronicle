import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import { toErrorResponse } from '@/services/errors';
import {
  importGlobalRulePack,
  listAvailableRulePacks,
} from '@/services/rulepack.service';

export async function GET() {
  try {
    const packs = listAvailableRulePacks();
    return NextResponse.json({ rulePacks: packs });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const body = await req.json();
    const result = importGlobalRulePack({
      actorUserId: user.id,
      rawConfig: body.config ?? body,
      changelog: body.changelog,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
