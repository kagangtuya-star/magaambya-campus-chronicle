import { evaluateCondition } from './conditions';
import { getEffectiveChapterCap } from './milestones';
import type {
  ActionDef,
  CharacterEvaluationState,
  RulePackConfig,
  TrackDef,
} from './types';

export interface ActionValidationInput {
  rulePack: RulePackConfig;
  action: ActionDef;
  state: CharacterEvaluationState;
  remainingTimeUnits: number;
  targetTrack?: TrackDef;
  targetTrackKey?: string;
  targetCurrentProgress?: number;
  targetWindowUsageCount?: number;
  npcContactable?: boolean;
  researchProject?: {
    id: string;
    status: string;
    currentProgress: number;
    targetProgress: number;
    trackKey: string;
  };
}

export interface ActionValidationResult {
  allowed: boolean;
  errors: string[];
  timeCost: number;
  progressGain: number;
  projectProgressGain: number;
}

export function resolveActionProgressGain(
  action: ActionDef,
  variables: Record<string, number | string | boolean>
): number {
  if (typeof action.fixedProgress === 'number') return action.fixedProgress;
  if (action.progressAmountVar) {
    const raw = variables[action.progressAmountVar];
    if (typeof raw === 'number') return raw;
  }
  return 0;
}

export function validateActionExecution(
  input: ActionValidationInput
): ActionValidationResult {
  const {
    action,
    state,
    remainingTimeUnits,
    targetTrack,
    targetCurrentProgress = 0,
    targetWindowUsageCount = 0,
    npcContactable = true,
    researchProject,
  } = input;

  const errors: string[] = [];
  const timeCost = action.timeCost;
  const progressGain = resolveActionProgressGain(action, state.variables);

  if (remainingTimeUnits < timeCost) {
    errors.push(`当前时间窗口额度不足（需要 ${timeCost}，剩余 ${remainingTimeUnits}）`);
  }

  if (action.condition) {
    const cond = evaluateCondition(action.condition, state, {
      selfTrackKey: input.targetTrackKey,
    });
    if (!cond.passed) {
      errors.push(...cond.reasons);
    }
  }

  if (
    action.perTargetWindowLimit != null &&
    targetWindowUsageCount >= action.perTargetWindowLimit
  ) {
    errors.push(
      `本时间窗口内对同一目标最多执行 ${action.perTargetWindowLimit} 次该行动（已执行 ${targetWindowUsageCount} 次）`
    );
  }

  if (action.targetType === 'npc') {
    if (!npcContactable) {
      errors.push('该 NPC 当前处于不可联络状态');
    }
    if (targetTrack) {
      const cap = getEffectiveChapterCap(targetTrack, state.campaignStage);
      if (cap != null && targetCurrentProgress >= cap) {
        errors.push(
          `该 NPC 已达到当前阶段进度上限（${targetCurrentProgress}/${cap}），投入前已被拦截`
        );
      }
    }
  }

  if (action.targetType === 'track_category') {
    if (!targetTrack) {
      errors.push('必须指定有效的目标成长轨道');
    } else {
      if (action.targetCategory && targetTrack.category !== action.targetCategory) {
        errors.push(`行动仅允许作用于 ${action.targetCategory} 类轨道`);
      }
      const cap = getEffectiveChapterCap(targetTrack, state.campaignStage);
      if (cap != null && targetCurrentProgress >= cap) {
        errors.push(`轨道「${targetTrack.name}」已达到上限（${targetCurrentProgress}/${cap}）`);
      }
    }
  }

  let projectProgressGain = 0;
  if (action.targetType === 'research_project') {
    if (!researchProject) {
      errors.push('必须指定一个已登记的研究项目');
    } else if (researchProject.status !== 'active' && researchProject.status !== 'approved') {
      errors.push(`研究项目当前状态（${researchProject.status}）不可投入研究行动`);
    } else if (researchProject.currentProgress >= researchProject.targetProgress) {
      errors.push('该研究项目已达到目标进度');
    } else {
      projectProgressGain = progressGain;
    }
  }

  return {
    allowed: errors.length === 0,
    errors,
    timeCost,
    progressGain: action.targetType === 'none' || action.targetType === 'retrain' ? 0 : progressGain,
    projectProgressGain,
  };
}
