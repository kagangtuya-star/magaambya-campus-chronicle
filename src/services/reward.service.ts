import { and, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import {
  characterAbilities,
  characters,
  npcs,
  resourcePools,
  rewardGrants,
  trackProgress,
} from '@/db/schema';
import {
  evaluateMilestone,
  planRewardEffects,
  type MilestoneDef,
  type RewardDef,
  type RulePackConfig,
} from '@/engine';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import { requireCampaignGm } from './campaign.service';
import {
  buildCharacterEvaluationState,
  requireCharacterAccess,
  resolveNpcTrackDef,
} from './character.service';
import { AppError } from './errors';

function locateMilestoneAndReward(params: {
  campaignId: string;
  trackKey: string;
  milestoneKey: string;
  rewardKey: string;
  rulePack: RulePackConfig;
  db: AppDb;
}): { milestone: MilestoneDef; reward: RewardDef; progressSource: 'track' | 'derived'; npcId?: string } {
  const { campaignId, trackKey, milestoneKey, rewardKey, rulePack, db } = params;

  // Check NPC track
  if (trackKey.startsWith('npc:')) {
    const npcId = trackKey.slice(4);
    const npcRow = db
      .select()
      .from(npcs)
      .where(and(eq(npcs.id, npcId), eq(npcs.campaignId, campaignId)))
      .get();
    if (!npcRow) throw new AppError(404, 'NOT_FOUND', '未找到对应 NPC');
    const trackDef = resolveNpcTrackDef(npcRow, rulePack);
    const ms = trackDef.milestones.find((m) => m.key === milestoneKey);
    if (!ms) throw new AppError(404, 'NOT_FOUND', '未找到对应 NPC 节点');
    const reward = ms.rewards.find((r) => r.key === rewardKey);
    if (!reward) throw new AppError(404, 'NOT_FOUND', '未找到对应节点奖励');
    return {
      milestone: ms,
      reward: { ...reward, effects: reward.effects.map((effect) =>
        'trackKey' in effect && effect.trackKey === '$SELF' ? { ...effect, trackKey } : effect
      ) },
      progressSource: 'track', npcId,
    };
  }

  // Check normal tracks
  const trackDef = rulePack.tracks.find((t) => t.key === trackKey);
  if (trackDef) {
    const ms = trackDef.milestones.find((m) => m.key === milestoneKey);
    if (!ms) throw new AppError(404, 'NOT_FOUND', '未找到成长节点');
    const reward = ms.rewards.find((r) => r.key === rewardKey);
    if (!reward) throw new AppError(404, 'NOT_FOUND', '未找到奖励定义');
    return { milestone: ms, reward, progressSource: 'track' };
  }

  // Check derived metric milestones (e.g. total_academic Academic Ranks)
  const metricDef = rulePack.derivedMetrics.find((m) => m.key === trackKey);
  if (metricDef?.milestones) {
    const ms = metricDef.milestones.find((m) => m.key === milestoneKey);
    if (!ms) throw new AppError(404, 'NOT_FOUND', '未找到派生节点');
    const reward = ms.rewards.find((r) => r.key === rewardKey);
    if (!reward) throw new AppError(404, 'NOT_FOUND', '未找到派生节点奖励');
    return { milestone: ms, reward, progressSource: 'derived' };
  }

  throw new AppError(404, 'NOT_FOUND', `未找到轨道或指标：${trackKey}`);
}

function applyApprovedRewardPlan(params: {
  campaignId: string;
  character: typeof characters.$inferSelect;
  grantId: string;
  plan: ReturnType<typeof planRewardEffects>;
  tx: AppDb;
}) {
  const { campaignId, character, grantId, plan, tx } = params;
  const now = new Date().toISOString();

  // Grant abilities
  for (const abKey of plan.abilitiesToGrant) {
    const exists = tx
      .select()
      .from(characterAbilities)
      .where(
        and(
          eq(characterAbilities.characterId, character.id),
          eq(characterAbilities.abilityKey, abKey)
        )
      )
      .get();
    if (!exists) {
      tx.insert(characterAbilities)
        .values({
          id: generateId('cab'),
          campaignId,
          characterId: character.id,
          abilityKey: abKey,
          sourceGrantId: grantId,
          active: true,
          notes: '',
          createdAt: now,
        })
        .run();
    }
  }

  // Apply flags
  if (Object.keys(plan.flagsToSet).length > 0) {
    const flags = JSON.parse(character.flagsJson || '{}') as Record<
      string,
      boolean | string | number
    >;
    Object.assign(flags, plan.flagsToSet);
    tx.update(characters)
      .set({ flagsJson: JSON.stringify(flags), updatedAt: now })
      .where(eq(characters.id, character.id))
      .run();
  }

  // Apply resource adjustments (supports max_of non-stacking semantics!)
  for (const adj of plan.resourceAdjustments) {
    const existingPool = tx
      .select()
      .from(resourcePools)
      .where(
        and(
          eq(resourcePools.characterId, character.id),
          eq(resourcePools.resourceKey, adj.resourceKey)
        )
      )
      .get();

    if (!existingPool) {
      const initialMax = Math.max(0, adj.setMax ?? adj.deltaMax ?? 0);
      tx.insert(resourcePools)
        .values({
          id: generateId('res'),
          campaignId,
          characterId: character.id,
          resourceKey: adj.resourceKey,
          name: adj.name || adj.resourceKey,
          current: initialMax,
          max: initialMax,
          recoveryTrigger: adj.recoveryTrigger || 'daily_prep',
          sharedGroup: adj.sharedGroup ?? null,
          updatedAt: now,
        })
        .run();
    } else {
      let nextMax = existingPool.max;
      if (adj.setMax !== undefined) {
        nextMax =
          adj.mode === 'max_of' ? Math.max(existingPool.max, adj.setMax) : adj.setMax;
      } else if (adj.deltaMax !== undefined) {
        nextMax = Math.max(0, existingPool.max + adj.deltaMax);
      }
      let nextCurrent = existingPool.current;
      if (adj.deltaCurrent !== undefined) {
        nextCurrent = Math.max(0, Math.min(nextMax, existingPool.current + adj.deltaCurrent));
      } else if (nextCurrent > nextMax) {
        nextCurrent = nextMax;
      }
      tx.update(resourcePools)
        .set({ max: nextMax, current: nextCurrent, updatedAt: now })
        .where(eq(resourcePools.id, existingPool.id))
        .run();
    }
  }

  // Apply track progress deltas
  for (const td of plan.trackProgressDeltas) {
    const existing = tx
      .select()
      .from(trackProgress)
      .where(
        and(
          eq(trackProgress.characterId, character.id),
          eq(trackProgress.trackKey, td.trackKey)
        )
      )
      .get();
    if (existing) {
      tx.update(trackProgress)
        .set({ progress: Math.max(0, existing.progress + td.delta), updatedAt: now })
        .where(eq(trackProgress.id, existing.id))
        .run();
    }
  }
}

export function claimMilestoneReward(params: {
  campaignId: string;
  characterId: string;
  trackKey: string;
  milestoneKey: string;
  rewardKey: string;
  selectedSlotKey?: string;
  selectedOption?: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { campaign, member, rulePack, character } = requireCharacterAccess(
      params.campaignId,
      params.characterId,
      params.actorUserId,
      true,
      txDb
    );

    const located = locateMilestoneAndReward({
      campaignId: params.campaignId,
      trackKey: params.trackKey,
      milestoneKey: params.milestoneKey,
      rewardKey: params.rewardKey,
      rulePack,
      db: txDb,
    });

    const { state, derived } = buildCharacterEvaluationState(
      campaign,
      character,
      rulePack,
      txDb
    );

    const progressVal =
      located.progressSource === 'derived'
        ? derived.values[params.trackKey] ?? 0
        : state.trackProgress[params.trackKey] ?? 0;

    const evaluated = evaluateMilestone(
      params.trackKey,
      located.milestone,
      progressVal,
      state,
      { npcId: located.npcId }
    );

    if (evaluated.status === 'claimed' || evaluated.status === 'equipped') {
      throw new AppError(409, 'CONFLICT', '该节点奖励已经领取，不可重复领取');
    }
    if (evaluated.status === 'pending_approval') {
      throw new AppError(409, 'CONFLICT', '该节点奖励已提交审批，请等待 GM 处理');
    }
    if (evaluated.status !== 'claimable') {
      throw new AppError(
        409,
        'PRECONDITION_FAILED',
        `尚未满足领取条件：${evaluated.unmetReasons.join('；')}`
      );
    }

    if (located.npcId) {
      for (const effect of located.reward.effects) {
        if (effect.type === 'GRANT_CHOICE' && effect.options?.length && !effect.options.includes(params.selectedOption ?? '')) {
          throw new AppError(400, 'VALIDATION_ERROR', '请选择该奖励允许的内容');
        }
      }
    }

    const existingGrants = tx
      .select()
      .from(rewardGrants)
      .where(eq(rewardGrants.characterId, character.id))
      .all();

    const activeGrants = existingGrants.filter(
      (g) => g.status === 'claimed' || g.status === 'equipped' || g.status === 'pending_approval'
    );
    const alreadyClaimedComposite = activeGrants.some(
      (g) =>
        g.trackKey === params.trackKey &&
        g.milestoneKey === params.milestoneKey &&
        g.rewardKey === params.rewardKey
    );
    const alreadyClaimedUniqueKeys = new Set(
      activeGrants.map((g) => g.uniqueKey).filter((k): k is string => Boolean(k))
    );

    const plan = planRewardEffects({
      rulePack,
      reward: located.reward,
      state,
      alreadyClaimedComposite,
      alreadyClaimedUniqueKeys,
      selectedSlotKey: params.selectedSlotKey,
      selectedOptionLabel: params.selectedOption,
    });

    if (!plan.allowed) {
      throw new AppError(409, 'CONFLICT', plan.errors.join('；'));
    }

    const needsApproval =
      (located.milestone.requiresApproval || located.reward.requiresApproval) &&
      member.role !== 'gm';

    const grantId = generateId('grt');
    const now = new Date().toISOString();
    const status = needsApproval
      ? 'pending_approval'
      : plan.slotInstall
        ? 'equipped'
        : 'claimed';

    tx.insert(rewardGrants)
      .values({
        id: grantId,
        campaignId: params.campaignId,
        characterId: character.id,
        trackKey: params.trackKey,
        milestoneKey: params.milestoneKey,
        rewardKey: located.reward.key,
        rewardName: located.reward.name,
        uniqueKey: located.reward.uniqueKey ?? null,
        status,
        selectedOption: params.selectedOption ?? null,
        installedSlotKey: plan.slotInstall?.slotKey ?? null,
        effectsSnapshotJson: JSON.stringify(located.reward.effects),
        legacyRuleVersion: null,
        notes: null,
        approvedByUserId: needsApproval ? null : params.actorUserId,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    if (!needsApproval) {
      applyApprovedRewardPlan({
        campaignId: params.campaignId,
        character,
        grantId,
        plan,
        tx: txDb,
      });
    }

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: needsApproval ? 'REWARD_SUBMITTED_FOR_APPROVAL' : 'REWARD_CLAIMED',
        entityType: 'reward_grant',
        entityId: grantId,
        summary: `${character.name} ${needsApproval ? '提交审批' : '领取奖励'}「${located.reward.name}」`,
        payload: {
          trackKey: params.trackKey,
          milestoneKey: params.milestoneKey,
          selectedSlotKey: params.selectedSlotKey,
          selectedOption: params.selectedOption,
        },
      },
      txDb
    );

    return { id: grantId, status };
  });
}

export function gmReviewRewardGrant(params: {
  campaignId: string;
  grantId: string;
  approve: boolean;
  reason?: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { campaign, rulePack } = requireCampaignGm(
      params.campaignId,
      params.actorUserId,
      txDb
    );

    const grant = tx
      .select()
      .from(rewardGrants)
      .where(
        and(
          eq(rewardGrants.id, params.grantId),
          eq(rewardGrants.campaignId, params.campaignId)
        )
      )
      .get();
    if (!grant) throw new AppError(404, 'NOT_FOUND', '未找到待审批奖励记录');
    if (grant.status !== 'pending_approval') {
      throw new AppError(409, 'CONFLICT', '该奖励记录不处于待审批状态');
    }

    const now = new Date().toISOString();
    if (!params.approve) {
      tx.update(rewardGrants)
        .set({
          status: 'revoked',
          notes: params.reason || 'GM 驳回',
          approvedByUserId: params.actorUserId,
          updatedAt: now,
        })
        .where(eq(rewardGrants.id, grant.id))
        .run();

      writeAuditLog(
        {
          campaignId: params.campaignId,
          actorUserId: params.actorUserId,
          action: 'REWARD_REJECTED',
          entityType: 'reward_grant',
          entityId: grant.id,
          summary: `GM 驳回奖励「${grant.rewardName}」`,
          payload: { reason: params.reason },
        },
        txDb
      );
      return { status: 'revoked' };
    }

    const char = tx
      .select()
      .from(characters)
      .where(eq(characters.id, grant.characterId))
      .get();
    if (!char) throw new AppError(404, 'NOT_FOUND', '未找到对应角色');

    const { state } = buildCharacterEvaluationState(campaign, char, rulePack, txDb);
    const rewardDef: RewardDef = {
      key: grant.rewardKey,
      name: grant.rewardName,
      description: '',
      uniqueKey: grant.uniqueKey ?? undefined,
      effects: JSON.parse(grant.effectsSnapshotJson || '[]'),
    };
    const plan = planRewardEffects({
      rulePack,
      reward: rewardDef,
      state,
      alreadyClaimedComposite: false,
      alreadyClaimedUniqueKeys: new Set(),
      selectedSlotKey: grant.installedSlotKey ?? undefined,
      selectedOptionLabel: grant.selectedOption ?? undefined,
    });
    if (!plan.allowed) {
      throw new AppError(409, 'CONFLICT', plan.errors.join('；'));
    }

    const finalStatus = grant.installedSlotKey ? 'equipped' : 'claimed';
    tx.update(rewardGrants)
      .set({
        status: finalStatus,
        approvedByUserId: params.actorUserId,
        updatedAt: now,
      })
      .where(eq(rewardGrants.id, grant.id))
      .run();

    applyApprovedRewardPlan({
      campaignId: params.campaignId,
      character: char,
      grantId: grant.id,
      plan,
      tx: txDb,
    });

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'REWARD_APPROVED',
        entityType: 'reward_grant',
        entityId: grant.id,
        summary: `GM 批准 ${char.name} 领取「${grant.rewardName}」`,
      },
      txDb
    );

    return { status: finalStatus };
  });
}
