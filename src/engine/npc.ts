import { z } from 'zod';
import { evaluateCondition } from './conditions';
import { AbilityDefSchema, ConditionNodeSchema, TrackDefSchema } from './schemas';
import type {
  AbilityDef, CharacterEvaluationState, NpcAbilityDef, NpcCoopConfig,
  NpcDefinition,
} from './types';

export const NpcAbilitySchema = AbilityDefSchema.extend({
  name: z.string().trim().min(1).max(120),
  dailyLimit: z.number().int().min(0).nullable().optional(),
  unlockMilestoneKey: z.string().min(1).nullable().optional(),
  minLevel: z.number().int().min(1).optional(),
  enhancementCondition: ConditionNodeSchema.optional(),
  enhancedTier2Condition: ConditionNodeSchema.optional(),
});

export const NpcCoopConfigSchema = z.object({
  abilities: z.array(NpcAbilitySchema).max(100),
  dailyLimit: z.number().int().min(0).nullable(),
  dailyLimitIncreases: z.array(z.object({
    milestoneKey: z.string().min(1), limit: z.number().int().min(0),
  })),
  signatureDailyLimit: z.number().int().min(0).nullable(),
});

export const NpcDefinitionSchema = z.object({
  track: TrackDefSchema,
  coop: NpcCoopConfigSchema,
}).superRefine(({ track, coop }, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
  const keys = new Set<string>();
  const events = new Set<string>();
  const orders = new Set<number>();
  for (const ms of track.milestones) {
    if (keys.has(ms.key)) fail(`节点标识重复：${ms.key}`);
    if (orders.has(ms.order)) fail(`节点排序重复：${ms.order}`);
    keys.add(ms.key);
    orders.add(ms.order);
    if (track.maxProgress != null && ms.threshold > track.maxProgress) {
      fail(`节点「${ms.title}」门槛超过轨道上限`);
    }
    if (!ms.rewards.length) fail(`节点「${ms.title}」至少需要一项奖励`);
    if (new Set(ms.rewards.map((r) => r.key)).size !== ms.rewards.length) {
      fail(`节点「${ms.title}」奖励标识重复`);
    }
    if (ms.requiresStoryEventKey) {
      if (events.has(ms.requiresStoryEventKey)) fail('每个节点应使用独立的剧情事件');
      events.add(ms.requiresStoryEventKey);
    }
  }
  if (new Set(coop.abilities.map((a) => a.key)).size !== coop.abilities.length) {
    fail('能力标识不能重复');
  }
  for (const ab of coop.abilities) {
    if (ab.unlockMilestoneKey && !keys.has(ab.unlockMilestoneKey)) {
      fail(`能力「${ab.name}」关联的解锁节点不存在`);
    }
  }
  for (const increase of coop.dailyLimitIncreases) {
    if (!keys.has(increase.milestoneKey)) fail('调用次数提升关联的节点不存在');
  }
  for (const cap of track.chapterCaps ?? []) {
    if (track.maxProgress != null && cap.cap > track.maxProgress) fail('章节上限不能超过轨道上限');
  }
  if (new Set(track.chapterCaps?.map((c) => c.maxStage)).size !== (track.chapterCaps?.length ?? 0)) {
    fail('章节上限的截至章节不能重复');
  }
});

export interface NpcUsage {
  abilityKey: string;
  abilitySnapshotJson?: string | null;
}

export function wasSignatureUsage(usage: NpcUsage, abilities: AbilityDef[]): boolean {
  const definition = usage.abilitySnapshotJson
    ? JSON.parse(usage.abilitySnapshotJson) as AbilityDef
    : abilities.find((a) => a.key === usage.abilityKey);
  return Boolean(definition?.isSignaturePerNpc);
}

export function getNpcDailyLimit(coop: NpcCoopConfig, trackKey: string, state?: CharacterEvaluationState): number | null {
  if (coop.dailyLimit == null) return null;
  return coop.dailyLimitIncreases.reduce((limit, increase) =>
    state?.claimedMilestones[`${trackKey}:${increase.milestoneKey}`]
      ? Math.max(limit, increase.limit) : limit, coop.dailyLimit);
}

export function evaluateNpcAbility(params: {
  ability: NpcAbilityDef; definition: NpcDefinition;
  state?: CharacterEvaluationState; usages: NpcUsage[];
  contactable: boolean;
}) {
  const { ability, definition, state, usages, contactable } = params;
  const reasons: string[] = [];
  const trackKey = definition.track.key;
  if (!state) reasons.push('请先选择角色');
  if (ability.unlockMilestoneKey && !state?.claimedMilestones[`${trackKey}:${ability.unlockMilestoneKey}`]) {
    const milestone = definition.track.milestones.find((m) => m.key === ability.unlockMilestoneKey);
    reasons.push(`需领取节点「${milestone?.title ?? ability.unlockMilestoneKey}」`);
  }
  if (ability.minLevel && (!state || state.level < ability.minLevel)) reasons.push(`需要角色达到 ${ability.minLevel} 级`);
  if (state) reasons.push(...evaluateCondition(ability.condition, state, { selfTrackKey: trackKey }).reasons);
  const unlocked = reasons.length === 0;
  const dailyMax = getNpcDailyLimit(definition.coop, trackKey, state);
  const signatureUsed = usages.filter((u) => wasSignatureUsage(u, definition.coop.abilities)).length;
  const abilityUsed = usages.filter((u) => u.abilityKey === ability.key).length;
  const unavailable = [...reasons];
  if (!contactable) unavailable.push('该 NPC 当前不可联络');
  if (dailyMax != null && usages.length >= dailyMax) unavailable.push(`该 NPC 今日调用次数已达上限（${usages.length}/${dailyMax}）`);
  if (ability.dailyLimit != null && abilityUsed >= ability.dailyLimit) unavailable.push(`该能力今日调用次数已达上限（${abilityUsed}/${ability.dailyLimit}）`);
  if (ability.isSignaturePerNpc && definition.coop.signatureDailyLimit != null && signatureUsed >= definition.coop.signatureDailyLimit) {
    unavailable.push('该 NPC 今日签名协力次数已达上限');
  }
  const enhancementLevel: 0 | 1 | 2 = state && ability.enhancedResourceCosts &&
    evaluateCondition(ability.enhancementCondition, state, { selfTrackKey: trackKey }).passed
    ? ability.enhancedTier2Condition && evaluateCondition(ability.enhancedTier2Condition, state, { selfTrackKey: trackKey }).passed ? 2 : 1 : 0;
  const costReasons = (enhanced: boolean) => {
    const costs = enhanced ? ability.enhancedResourceCosts ?? [] : ability.resourceCosts ?? [];
    return aggregateAbilityCosts(costs).flatMap((cost) => state && (state.resources[cost.resourceKey]?.current ?? 0) < cost.amount
      ? [`资源「${cost.resourceKey}」不足（需要 ${cost.amount}）`] : []);
  };
  const standardReasons = [...unavailable, ...costReasons(false)];
  const enhancedReasons = [...unavailable, ...(enhancementLevel ? [] : ['尚未开放强化']), ...costReasons(true)];
  return {
    unlocked, unlockHint: reasons.join('；'), enhancementLevel, abilityUsed,
    canInvoke: standardReasons.length === 0, unavailableReason: standardReasons.join('；'),
    canInvokeEnhanced: enhancedReasons.length === 0, enhancedUnavailableReason: enhancedReasons.join('；'),
  };
}

export function aggregateAbilityCosts(costs: NonNullable<AbilityDef['resourceCosts']>) {
  const totals = new Map<string, number>();
  for (const cost of costs) totals.set(cost.resourceKey, (totals.get(cost.resourceKey) ?? 0) + cost.amount);
  return [...totals].map(([resourceKey, amount]) => ({ resourceKey, amount }));
}
