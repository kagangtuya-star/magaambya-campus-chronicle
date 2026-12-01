import { evaluateCondition } from './conditions';
import type {
  CharacterEvaluationState,
  EvaluatedMilestone,
  MilestoneDef,
  RewardLifecycleStatus,
  TrackDef,
} from './types';

export function evaluateMilestone(
  trackKey: string,
  milestone: MilestoneDef,
  progress: number,
  state: CharacterEvaluationState,
  options: { npcId?: string } = {}
): EvaluatedMilestone {
  const compositeKey = `${trackKey}:${milestone.key}`;
  const storyEventKey = milestone.requiresStoryEventKey
    ? options.npcId
      ? `npc:${options.npcId}:${milestone.requiresStoryEventKey}`
      : milestone.requiresStoryEventKey
    : undefined;
  const storyEventRequired = Boolean(storyEventKey);
  const storyEventCompleted = storyEventKey
    ? state.completedEvents.has(storyEventKey)
    : true;

  if (state.revokedMilestones[compositeKey]) {
    return {
      trackKey,
      milestone,
      progress,
      status: 'revoked',
      unmetReasons: ['奖励已被停用或撤销'],
      storyEventRequired,
      storyEventCompleted,
    };
  }

  if (state.claimedMilestones[compositeKey]) {
    // Check if any slot holds a grant for this milestone -> 'equipped'
    const isEquipped = Object.values(state.occupiedSlots).some(
      (slot) => slot && slot.grantId === compositeKey
    );
    return {
      trackKey,
      milestone,
      progress,
      status: isEquipped ? 'equipped' : 'claimed',
      unmetReasons: [],
      storyEventRequired,
      storyEventCompleted,
    };
  }

  if (state.pendingApprovalMilestones[compositeKey]) {
    return {
      trackKey,
      milestone,
      progress,
      status: 'pending_approval',
      unmetReasons: ['等待 GM 审批'],
      storyEventRequired,
      storyEventCompleted,
    };
  }

  const unmetReasons: string[] = [];

  if (progress < milestone.threshold) {
    unmetReasons.push(`需要进度 ${milestone.threshold}（当前 ${progress}）`);
  }

  if (milestone.minLevel != null && state.level < milestone.minLevel) {
    unmetReasons.push(`需要角色等级 ${milestone.minLevel} 级（当前 ${state.level} 级）`);
  }

  if (storyEventRequired && !storyEventCompleted) {
    unmetReasons.push(`需要完成对应剧情事件`);
  }

  if (milestone.condition) {
    const condRes = evaluateCondition(milestone.condition, state, {
      selfTrackKey: trackKey,
    });
    if (!condRes.passed) {
      unmetReasons.push(...condRes.reasons);
    }
  }

  let status: RewardLifecycleStatus;
  if (progress < milestone.threshold) {
    status = 'locked';
  } else if (unmetReasons.length > 0) {
    status = 'progress_met_condition_unmet';
  } else {
    status = 'claimable';
  }

  return {
    trackKey,
    milestone,
    progress,
    status,
    unmetReasons,
    storyEventRequired,
    storyEventCompleted,
  };
}

export function evaluateTrackMilestones(
  track: TrackDef,
  progress: number,
  state: CharacterEvaluationState,
  options: { npcId?: string; trackKeyOverride?: string } = {}
): EvaluatedMilestone[] {
  const tk = options.trackKeyOverride ?? track.key;
  return [...track.milestones]
    .sort((a, b) => a.order - b.order)
    .map((m) => evaluateMilestone(tk, m, progress, state, { npcId: options.npcId }));
}

export function getEffectiveChapterCap(
  track: Pick<TrackDef, 'maxProgress' | 'chapterCaps'>,
  campaignStage: number
): number | null {
  let cap: number | null = track.maxProgress ?? null;
  if (track.chapterCaps && track.chapterCaps.length > 0) {
    const sorted = [...track.chapterCaps].sort((a, b) => a.maxStage - b.maxStage);
    const matching = sorted.find((c) => campaignStage <= c.maxStage);
    if (matching) {
      cap = cap == null ? matching.cap : Math.min(cap, matching.cap);
    }
  }
  return cap;
}
