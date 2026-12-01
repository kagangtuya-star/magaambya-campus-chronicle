import { NextRequest, NextResponse } from 'next/server';
import { requireCurrentUser } from '@/services/auth.service';
import {
  buildCharacterEvaluationState,
  requireCharacterAccess,
} from '@/services/character.service';
import { toErrorResponse } from '@/services/errors';
import { executeDailyPrep } from '@/services/resource.service';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ campaignId: string; characterId: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { campaignId, characterId } = await context.params;
    const { campaign, rulePack, character } = requireCharacterAccess(
      campaignId,
      characterId,
      user.id,
      true
    );
    const { derived } = buildCharacterEvaluationState(campaign, character, rulePack);
    const result = executeDailyPrep({
      campaignId,
      characterId,
      userId: user.id,
      derivedValues: derived.values,
    });
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
