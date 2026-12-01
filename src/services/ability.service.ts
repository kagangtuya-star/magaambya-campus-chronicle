import { and, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import { abilityUsageLogs, npcs, resourcePools } from '@/db/schema';
import { evaluateCondition } from '@/engine';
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
    const { campaign, rulePack, character } = requireCharacterAccess(
      params.campaignId,
      params.characterId,
      params.actorUserId,
      true,
      txDb
    );

    const ability = rulePack.abilities.find((a) => a.key === params.abilityKey);
    if (!ability) {
      throw new AppError(404, 'NOT_FOUND', `未找到能力定义：${params.abilityKey}`);
    }

    const { state } = buildCharacterEvaluationState(campaign, character, rulePack, txDb);

    // Condition check
    if (ability.condition) {
      const res = evaluateCondition(ability.condition, state);
      if (!res.passed) {
        throw new AppError(409, 'PRECONDITION_FAILED', res.reasons.join('；'));
      }
    }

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
      const trackKey = `npc:${npcRow.id}`;

      if (ability.tier === 'basic' && !state.claimedMilestones[`${trackKey}:coop_1`]) {
        throw new AppError(409, 'PRECONDITION_FAILED', '尚未解锁该 NPC 的 I：熟识（基本协力）');
      }
      if (ability.tier === 'advanced' && !state.claimedMilestones[`${trackKey}:coop_3`]) {
        throw new AppError(409, 'PRECONDITION_FAILED', '尚未解锁该 NPC 的 III：信任（进阶协力）');
      }
      if (ability.tier === 'signature' && !state.claimedMilestones[`${trackKey}:coop_5`]) {
        throw new AppError(409, 'PRECONDITION_FAILED', '尚未解锁该 NPC 的 V：羁绊（签名协力）');
      }

      if (params.useEnhanced && !state.flags['coop_enhance_1']) {
        throw new AppError(409, 'PRECONDITION_FAILED', '人际网络总值 S 尚未解锁基本协力强化');
      }

      // Per-NPC daily limit: 1 by default, 2 if Coop IV (默契协力) claimed; signature max 1/day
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

      const maxCalls = state.claimedMilestones[`${trackKey}:coop_4`] ? 2 : 1;
      if (todayNpcUsage.length >= maxCalls) {
        throw new AppError(
          409,
          'INSUFFICIENT_RESOURCE',
          `今日对 ${npcRow.name} 的协力调用次数已达上限（${todayNpcUsage.length}/${maxCalls}）`
        );
      }

      if (ability.isSignaturePerNpc) {
        const sigUsed = todayNpcUsage.some((u) => {
          const def = rulePack.abilities.find((a) => a.key === u.abilityKey);
          return def?.isSignaturePerNpc;
        });
        if (sigUsed) {
          throw new AppError(409, 'INSUFFICIENT_RESOURCE', `今日已调用过 ${npcRow.name} 的签名协力（每日限 1 次）`);
        }
      }
    } else {
      // Non-NPC ability must be owned by character
      if (!state.ownedAbilities.has(ability.key)) {
        throw new AppError(409, 'PRECONDITION_FAILED', `角色尚未习得能力「${ability.name}」`);
      }
    }

    // Resource costs (check all BEFORE deducting)
    const costs =
      params.useEnhanced && ability.enhancedResourceCosts
        ? ability.enhancedResourceCosts
        : ability.resourceCosts ?? [];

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
