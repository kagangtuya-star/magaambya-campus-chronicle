import { and, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import { characters, resourcePools } from '@/db/schema';
import type { RulePackConfig } from '@/engine';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import { requireCampaignMembership } from './campaign.service';
import { AppError } from './errors';

export function ensureBaseResourcePoolsForCharacter(
  campaignId: string,
  characterId: string,
  rulePack: RulePackConfig,
  db: AppDb = getDb()
): void {
  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(resourcePools)
    .where(eq(resourcePools.characterId, characterId))
    .all();
  const byKey = new Set(existing.map((r) => r.resourceKey));

  for (const def of rulePack.resources) {
    if (!byKey.has(def.key)) {
      db.insert(resourcePools)
        .values({
          id: generateId('res'),
          campaignId,
          characterId,
          resourceKey: def.key,
          name: def.name,
          current: def.baseMax,
          max: def.baseMax,
          recoveryTrigger: def.recoveryTrigger,
          sharedGroup: def.sharedGroup ?? null,
          updatedAt: now,
        })
        .run();
    }
  }
}

/**
 * Syncs dynamic max values (e.g. coop_points max derived from social_network_s)
 * WITHOUT refilling spent points intraday (per rules: "日内提高网络上限不会立即补充已经消耗的点数").
 */
export function syncDynamicResourceCaps(
  campaignId: string,
  characterId: string,
  rulePack: RulePackConfig,
  derivedValues: Record<string, number>,
  db: AppDb = getDb()
): void {
  ensureBaseResourcePoolsForCharacter(campaignId, characterId, rulePack, db);
  const now = new Date().toISOString();

  for (const def of rulePack.resources) {
    if (!def.dynamicMaxMetric) continue;
    const computedMax = Math.max(def.baseMax, derivedValues[def.dynamicMaxMetric] ?? 0);
    const pool = db
      .select()
      .from(resourcePools)
      .where(
        and(
          eq(resourcePools.characterId, characterId),
          eq(resourcePools.resourceKey, def.key)
        )
      )
      .get();

    if (pool && pool.max !== computedMax) {
      db.update(resourcePools)
        .set({
          max: computedMax,
          current: Math.min(pool.current, computedMax),
          updatedAt: now,
        })
        .where(eq(resourcePools.id, pool.id))
        .run();
    }
  }
}

export function spendCharacterResource(params: {
  campaignId: string;
  characterId: string;
  userId: string;
  resourceKey: string;
  amount: number;
  note?: string;
}) {
  const db = getDb();
  const { member } = requireCampaignMembership(params.campaignId, params.userId, db);
  const char = db
    .select()
    .from(characters)
    .where(
      and(
        eq(characters.id, params.characterId),
        eq(characters.campaignId, params.campaignId)
      )
    )
    .get();
  if (!char) throw new AppError(404, 'NOT_FOUND', '未找到角色');
  if (member.role !== 'gm' && char.ownerUserId !== params.userId) {
    throw new AppError(403, 'FORBIDDEN', '无权操作他人角色资源');
  }
  if (params.amount <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', '消耗数量必须大于 0');
  }

  return db.transaction((tx) => {
    const pool = tx
      .select()
      .from(resourcePools)
      .where(
        and(
          eq(resourcePools.characterId, params.characterId),
          eq(resourcePools.resourceKey, params.resourceKey)
        )
      )
      .get();
    if (!pool) {
      throw new AppError(404, 'NOT_FOUND', `未找到资源池：${params.resourceKey}`);
    }
    if (pool.current < params.amount) {
      throw new AppError(
        409,
        'INSUFFICIENT_RESOURCE',
        `${pool.name}不足（需要 ${params.amount}，剩余 ${pool.current}）`
      );
    }

    const nextCurrent = pool.current - params.amount;
    const now = new Date().toISOString();
    tx.update(resourcePools)
      .set({ current: nextCurrent, updatedAt: now })
      .where(eq(resourcePools.id, pool.id))
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.userId,
        action: 'RESOURCE_SPENT',
        entityType: 'resource_pool',
        entityId: pool.id,
        summary: `${char.name} 消耗 ${pool.name} ×${params.amount}（剩余 ${nextCurrent}/${pool.max}）`,
        payload: { resourceKey: params.resourceKey, amount: params.amount, note: params.note || '' },
      },
      tx as unknown as AppDb
    );

    return { ...pool, current: nextCurrent };
  });
}

/**
 * Explicit in-game Daily Prep trigger.
 * Restores ONLY pools whose recoveryTrigger === 'daily_prep' and advances character's dailyPrepEpoch
 * (which resets per-NPC daily Coop call counters without relying on real-world dates!).
 */
export function executeDailyPrep(params: {
  campaignId: string;
  characterId: string;
  userId: string;
  derivedValues: Record<string, number>;
}) {
  const db = getDb();
  const { member, rulePack } = requireCampaignMembership(params.campaignId, params.userId, db);
  const char = db
    .select()
    .from(characters)
    .where(
      and(
        eq(characters.id, params.characterId),
        eq(characters.campaignId, params.campaignId)
      )
    )
    .get();
  if (!char) throw new AppError(404, 'NOT_FOUND', '未找到角色');
  if (member.role !== 'gm' && char.ownerUserId !== params.userId) {
    throw new AppError(403, 'FORBIDDEN', '无权为他人角色执行每日准备');
  }

  const now = new Date().toISOString();
  return db.transaction((tx) => {
    syncDynamicResourceCaps(
      params.campaignId,
      params.characterId,
      rulePack,
      params.derivedValues,
      tx as unknown as AppDb
    );

    const pools = tx
      .select()
      .from(resourcePools)
      .where(eq(resourcePools.characterId, params.characterId))
      .all();

    const restored: string[] = [];
    for (const pool of pools) {
      if (pool.recoveryTrigger === 'daily_prep') {
        tx.update(resourcePools)
          .set({ current: pool.max, updatedAt: now })
          .where(eq(resourcePools.id, pool.id))
          .run();
        restored.push(`${pool.name}(${pool.max})`);
      }
    }

    const nextEpoch = char.dailyPrepEpoch + 1;
    tx.update(characters)
      .set({
        dailyPrepEpoch: nextEpoch,
        lastDailyPrepAt: now,
        updatedAt: now,
      })
      .where(eq(characters.id, char.id))
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.userId,
        action: 'DAILY_PREP_EXECUTED',
        entityType: 'character',
        entityId: char.id,
        summary: `${char.name} 执行游戏内每日准备（第 ${nextEpoch} 日）`,
        payload: { restored, dailyPrepEpoch: nextEpoch },
      },
      tx as unknown as AppDb
    );

    return { dailyPrepEpoch: nextEpoch, lastDailyPrepAt: now, restored };
  });
}
