import type {
  CharacterEvaluationState,
  RewardDef,
  RewardEffect,
  RulePackConfig,
} from './types';

export interface RewardApplicationPlan {
  allowed: boolean;
  errors: string[];
  abilitiesToGrant: string[];
  flagsToSet: Record<string, boolean | string | number>;
  resourceAdjustments: Array<{
    resourceKey: string;
    name?: string;
    deltaCurrent?: number;
    deltaMax?: number;
    setMax?: number;
    mode?: 'add' | 'max_of';
    createIfMissing?: boolean;
    recoveryTrigger?: string;
    sharedGroup?: string;
  }>;
  trackProgressDeltas: Array<{ trackKey: string; delta: number }>;
  slotInstall?: {
    slotKey: string;
    abilityName: string;
    replaceExisting?: boolean;
  };
  manualSettlements: Array<{ title: string; instructions: string; category?: string }>;
  borrowCatalogGrants: Array<{
    catalogKey: string;
    catalogName: string;
    maxItems: number;
    maxItemLevelFormula: string;
  }>;
  choicesRecorded: Array<{ choiceGroup: string; count: number; description: string }>;
}

export function planRewardEffects(params: {
  rulePack: RulePackConfig;
  reward: RewardDef;
  state: CharacterEvaluationState;
  alreadyClaimedComposite: boolean;
  alreadyClaimedUniqueKeys: Set<string>;
  selectedSlotKey?: string;
  selectedOptionLabel?: string;
}): RewardApplicationPlan {
  const {
    rulePack,
    reward,
    state,
    alreadyClaimedComposite,
    alreadyClaimedUniqueKeys,
    selectedSlotKey,
    selectedOptionLabel,
  } = params;

  const errors: string[] = [];
  if (alreadyClaimedComposite) {
    errors.push(`奖励「${reward.name}」已经领取，不能重复领取`);
  }
  if (reward.uniqueKey && alreadyClaimedUniqueKeys.has(reward.uniqueKey)) {
    errors.push(`唯一奖励资格（${reward.uniqueKey}）已领取，不可重复叠加`);
  }

  const plan: RewardApplicationPlan = {
    allowed: false,
    errors,
    abilitiesToGrant: [],
    flagsToSet: {},
    resourceAdjustments: [],
    trackProgressDeltas: [],
    manualSettlements: [],
    borrowCatalogGrants: [],
    choicesRecorded: [],
  };

  for (const effect of reward.effects) {
    applySingleEffect(effect, rulePack, state, plan, selectedSlotKey, selectedOptionLabel);
  }

  plan.allowed = plan.errors.length === 0;
  return plan;
}

function applySingleEffect(
  effect: RewardEffect,
  rulePack: RulePackConfig,
  state: CharacterEvaluationState,
  plan: RewardApplicationPlan,
  selectedSlotKey?: string,
  selectedOptionLabel?: string
) {
  switch (effect.type) {
    case 'GRANT_ABILITY':
      if (!state.ownedAbilities.has(effect.abilityKey)) {
        plan.abilitiesToGrant.push(effect.abilityKey);
      }
      break;
    case 'GRANT_CHOICE':
      plan.choicesRecorded.push({
        choiceGroup: effect.choiceGroup,
        count: effect.count,
        description: selectedOptionLabel
          ? `${effect.description}（已选：${selectedOptionLabel}）`
          : effect.description,
      });
      break;
    case 'MODIFY_TRACK_PROGRESS':
      plan.trackProgressDeltas.push({ trackKey: effect.trackKey, delta: effect.delta });
      break;
    case 'MODIFY_RESOURCE':
      plan.resourceAdjustments.push({
        resourceKey: effect.resourceKey,
        deltaCurrent: effect.deltaCurrent,
        deltaMax: effect.deltaMax,
        setMax: effect.setMax,
        mode: effect.mode ?? 'add',
      });
      break;
    case 'CREATE_RESOURCE_POOL':
      plan.resourceAdjustments.push({
        resourceKey: effect.resourceKey,
        name: effect.name,
        setMax: effect.max,
        mode: 'max_of',
        createIfMissing: true,
        recoveryTrigger: effect.recoveryTrigger,
        sharedGroup: effect.sharedGroup,
      });
      break;
    case 'SET_FLAG':
      plan.flagsToSet[effect.flag] = effect.value;
      break;
    case 'UNLOCK_TRACK':
      plan.flagsToSet[`track_unlocked:${effect.trackKey}`] = true;
      break;
    case 'UNLOCK_MILESTONE':
      plan.flagsToSet[`milestone_unlocked:${effect.trackKey}:${effect.milestoneKey}`] = true;
      break;
    case 'UNLOCK_RESEARCH_SLOT':
      if (effect.branchKey && effect.slotNumber) {
        plan.flagsToSet[`research_slot:${effect.branchKey}:${effect.slotNumber}`] = true;
      }
      if (effect.branchKey && effect.costMultiplier != null) {
        plan.flagsToSet[`research_cost_mult:${effect.branchKey}`] = effect.costMultiplier;
      }
      break;
    case 'GRANT_BUILD_SLOT':
      plan.flagsToSet[`slot_unlocked:${effect.slotKey}`] = true;
      break;
    case 'QUALIFY_BUILD_SLOT': {
      if (selectedSlotKey) {
        if (!effect.allowedSlotKeys.includes(selectedSlotKey)) {
          plan.errors.push(`所选构筑位 ${selectedSlotKey} 超出该奖励允许范围`);
          return;
        }
        const slotDef = rulePack.slots.find((s) => s.key === selectedSlotKey);
        if (!slotDef) {
          plan.errors.push(`未找到构筑位定义：${selectedSlotKey}`);
          return;
        }
        if (state.level < slotDef.minLevel) {
          plan.errors.push(`构筑位「${slotDef.name}」需要角色等级 ${slotDef.minLevel} 级`);
          return;
        }
        if (state.occupiedSlots[selectedSlotKey]) {
          plan.errors.push(`构筑位「${slotDef.name}」已被占用，请选择空槽位或改领替代技能专长`);
          return;
        }
        plan.slotInstall = {
          slotKey: selectedSlotKey,
          abilityName: selectedOptionLabel || `${effect.theme || '校园'}构筑专长`,
          replaceExisting: false,
        };
      }
      break;
    }
    case 'INSTALL_ABILITY_TO_SLOT': {
      if (!effect.replaceExisting && state.occupiedSlots[effect.slotKey]) {
        plan.errors.push(`槽位 ${effect.slotKey} 已被占用`);
        return;
      }
      plan.slotInstall = {
        slotKey: effect.slotKey,
        abilityName: effect.abilityKey,
        replaceExisting: effect.replaceExisting,
      };
      break;
    }
    case 'GRANT_BORROW_CATALOG':
      plan.borrowCatalogGrants.push({
        catalogKey: effect.catalogKey,
        catalogName: effect.catalogName,
        maxItems: effect.maxItems,
        maxItemLevelFormula: effect.maxItemLevelFormula,
      });
      // Non-stacking shared borrow capacity: max_of across catalogs, capped at 2 by rules
      plan.resourceAdjustments.push({
        resourceKey: 'campus_borrow_slots',
        setMax: effect.maxItems,
        mode: 'max_of',
      });
      break;
    case 'MANUAL_SETTLEMENT':
      plan.manualSettlements.push({
        title: effect.title,
        instructions: effect.instructions,
        category: effect.category,
      });
      break;
  }
}
