import { and, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import { abilityUsageLogs, npcs, resourcePools } from '@/db/schema';
import { evaluateCondition } from '@/engine';
import { aggregateAbilityCosts, evaluateNpcAbility } from '@/engine/npc';
import { resolveNpcDefinition } from '@/lib/npc-presets';
import type { AbilityDef } from '@/engine/types';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import {
  buildCharacterEvaluationState,
  requireCharacterAccess,
} from './character.service';
import { AppError } from './errors';

export function invokeCharacterAbility(params: {
  campaignId: string;
  characterId: string;
  abilityKey: string;
  npcId?: string;
  useEnhanced?: boolean;
  note?: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { campaign, rulePack, character, member } = requireCharacterAccess(
      params.campaignId,
      params.characterId,
      params.actorUserId,
      true,
      txDb
    );

    const { state } = buildCharacterEvaluationState(campaign, character, rulePack, txDb);
    let ability: AbilityDef;
    let npcName = '';
    if (params.npcId) {
      const npcRow = tx
        .select()
        .from(npcs)
        .where(
          and(eq(npcs.id, params.npcId), eq(npcs.campaignId, params.campaignId))
        )
        .get();
      if (!npcRow) throw new AppError(404, 'NOT_FOUND', '未找到目标 NPC');
      npcName = npcRow.name;
      if (!npcRow.visible && member.role !== 'gm') {
        throw new AppError(404, 'NOT_FOUND', '未找到目标 NPC');
      }
      const definition = resolveNpcDefinition(npcRow, rulePack);
      const npcAbility = definition.coop.abilities.find((a) => a.key === params.abilityKey);
      if (!npcAbility) throw new AppError(404, 'NOT_FOUND', '该 NPC 未配置此能力');
      ability = npcAbility;
      const todayNpcUsage = tx
        .select()
        .from(abilityUsageLogs)
        .where(
          and(
            eq(abilityUsageLogs.characterId, character.id),
            eq(abilityUsageLogs.npcId, npcRow.id),
            eq(abilityUsageLogs.dailyPrepEpoch, character.dailyPrepEpoch)
          )
        )
        .all();

      const evaluation = evaluateNpcAbility({ ability: npcAbility, definition, state, usages: todayNpcUsage, contactable: npcRow.contactable });
      if (params.useEnhanced ? !evaluation.canInvokeEnhanced : !evaluation.canInvoke) {
        throw new AppError(409, 'PRECONDITION_FAILED', params.useEnhanced ? evaluation.enhancedUnavailableReason : evaluation.unavailableReason);
      }
    } else {
      const globalAbility = rulePack.abilities.find((a) => a.key === params.abilityKey);
      if (!globalAbility) throw new AppError(404, 'NOT_FOUND', `未找到能力定义：${params.abilityKey}`);
      ability = globalAbility;
      // Non-NPC ability must be owned by character
      if (!state.ownedAbilities.has(ability.key)) {
        throw new AppError(409, 'PRECONDITION_FAILED', `角色尚未习得能力「${ability.name}」`);
      }
      const condition = evaluateCondition(ability.condition, state);
      if (!condition.passed) throw new AppError(409, 'PRECONDITION_FAILED', condition.reasons.join('；'));
    }

    // Resource costs (check all BEFORE deducting)
    const costs = aggregateAbilityCosts(
      params.useEnhanced && ability.enhancedResourceCosts
        ? ability.enhancedResourceCosts
        : ability.resourceCosts ?? []);

    const now = new Date().toISOString();
    for (const c of costs) {
      const pool = tx
        .select()
        .from(resourcePools)
        .where(
          and(
            eq(resourcePools.characterId, character.id),
            eq(resourcePools.resourceKey, c.resourceKey)
          )
        )
        .get();
      if (!pool || pool.current < c.amount) {
        throw new AppError(
          409,
          'INSUFFICIENT_RESOURCE',
          `资源「${pool?.name || c.resourceKey}」不足（需要 ${c.amount}，剩余 ${pool?.current ?? 0}）`
        );
      }
    }

    for (const c of costs) {
      const pool = tx
        .select()
        .from(resourcePools)
        .where(
          and(
            eq(resourcePools.characterId, character.id),
            eq(resourcePools.resourceKey, c.resourceKey)
          )
        )
        .get()!;
      tx.update(resourcePools)
        .set({ current: pool.current - c.amount, updatedAt: now })
        .where(eq(resourcePools.id, pool.id))
        .run();
    }

    const logId = generateId('abl');
    tx.insert(abilityUsageLogs)
      .values({
        id: logId,
        campaignId: params.campaignId,
        characterId: character.id,
        abilityKey: ability.key,
        npcId: params.npcId ?? null,
        resourceKey: costs[0]?.resourceKey ?? null,
        resourceCost: costs[0]?.amount ?? 0,
        variant: params.useEnhanced ? 'enhanced' : 'standard',
        note: params.note || '',
        dailyPrepEpoch: character.dailyPrepEpoch,
        usedAt: now,
        abilitySnapshotJson: JSON.stringify(ability),
      })
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'ABILITY_INVOKED',
        entityType: 'ability_usage',
        entityId: logId,
        summary: `${character.name} 调用「${ability.name}」${npcName ? `（${npcName}）` : ''}${params.useEnhanced ? ' [强化]' : ''}`,
        payload: { abilityKey: ability.key, npcId: params.npcId, costs },
      },
      txDb
    );

    return { id: logId };
  });
}
