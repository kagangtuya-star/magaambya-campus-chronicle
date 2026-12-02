export type ConditionNode =
  | { op: 'ALL'; conditions: ConditionNode[] }
  | { op: 'ANY'; conditions: ConditionNode[] }
  | { op: 'NOT'; condition: ConditionNode }
  | { op: 'LEVEL_GTE'; value: number }
  | { op: 'LEVEL_LTE'; value: number }
  | { op: 'TRACK_PROGRESS_GTE'; trackKey: string; value: number }
  | { op: 'TRACK_PROGRESS_LTE'; trackKey: string; value: number }
  | { op: 'DERIVED_GTE'; metricKey: string; value: number }
  | { op: 'DERIVED_LTE'; metricKey: string; value: number }
  | { op: 'MILESTONE_CLAIMED'; trackKey: string; milestoneKey: string }
  | { op: 'HAS_ABILITY'; abilityKey: string }
  | { op: 'RESOURCE_GTE'; resourceKey: string; value: number }
  | { op: 'FLAG_SET'; flag: string; expected?: boolean | string | number }
  | { op: 'EVENT_COMPLETED'; eventKey: string }
  | { op: 'STAGE_GTE'; value: number }
  | { op: 'STAGE_LTE'; value: number }
  | { op: 'STAGE_EQ'; value: number }
  | { op: 'SLOT_AVAILABLE'; slotKey: string }
  | { op: 'CUSTOM_CHECK'; checkType: string; params?: Record<string, unknown> };

export type RewardEffect =
  | { type: 'GRANT_ABILITY'; abilityKey: string }
  | {
      type: 'GRANT_CHOICE';
      choiceGroup: string;
      count: number;
      description: string;
      options?: string[];
      fallbackDescription?: string;
    }
  | { type: 'MODIFY_TRACK_PROGRESS'; trackKey: string; delta: number }
  | {
      type: 'MODIFY_RESOURCE';
      resourceKey: string;
      deltaCurrent?: number;
      deltaMax?: number;
      setMax?: number;
      mode?: 'add' | 'max_of';
    }
  | {
      type: 'CREATE_RESOURCE_POOL';
      resourceKey: string;
      name: string;
      max: number;
      recoveryTrigger: ResourceRecoveryTrigger;
      sharedGroup?: string;
    }
  | { type: 'UNLOCK_TRACK'; trackKey: string }
  | { type: 'UNLOCK_MILESTONE'; trackKey: string; milestoneKey: string }
  | {
      type: 'UNLOCK_RESEARCH_SLOT';
      branchKey?: string;
      slotNumber?: number;
      costMultiplier?: number;
      description?: string;
    }
  | { type: 'SET_FLAG'; flag: string; value: boolean | string | number }
  | {
      type: 'GRANT_BUILD_SLOT';
      slotKey: string;
      name: string;
      tier: number;
      minLevel: number;
      maxFeatLevel: number;
    }
  | {
      type: 'QUALIFY_BUILD_SLOT';
      maxSlotTier: number;
      allowedSlotKeys: string[];
      theme?: string;
      allowsAttributeBoost?: boolean;
      fallbackDescription?: string;
    }
  | {
      type: 'INSTALL_ABILITY_TO_SLOT';
      slotKey: string;
      abilityKey: string;
      replaceExisting?: boolean;
    }
  | {
      type: 'GRANT_BORROW_CATALOG';
      catalogKey: string;
      catalogName: string;
      maxItems: number;
      maxItemLevelFormula: string;
      highTierItems?: number;
      highTierCap?: number;
      normalCap?: number;
    }
  | {
      type: 'MANUAL_SETTLEMENT';
      title: string;
      instructions: string;
      category?: string;
    };

export type ResourceRecoveryTrigger =
  | 'daily_prep'
  | 'window_start'
  | 'term_start'
  | 'manual';

export type RewardLifecycleStatus =
  | 'locked'
  | 'progress_met_condition_unmet'
  | 'claimable'
  | 'pending_approval'
  | 'claimed'
  | 'equipped'
  | 'revoked';

export interface RewardDef {
  key: string;
  name: string;
  description: string;
  requiresApproval?: boolean;
  uniqueKey?: string;
  effects: RewardEffect[];
}

export interface MilestoneDef {
  key: string;
  title: string;
  subtitle?: string;
  threshold: number;
  order: number;
  description: string;
  minLevel?: number;
  requiresApproval?: boolean;
  requiresStoryEventKey?: string;
  condition?: ConditionNode;
  rewards: RewardDef[];
}

export interface ChapterCapRule {
  maxStage: number;
  cap: number;
}

export interface TrackCategoryDef {
  key: string;
  name: string;
  color: string;
  icon: string;
  description?: string;
}

export interface TrackDef {
  key: string;
  name: string;
  englishName?: string;
  category: string;
  description: string;
  accentColor?: string;
  icon?: string;
  maxProgress?: number | null;
  milestoneCap?: number | null;
  chapterCaps?: ChapterCapRule[];
  sortOrder: number;
  isTemplate?: boolean;
  lockedByDefault?: boolean;
  milestones: MilestoneDef[];
}

export interface DerivedThresholdTier {
  min: number;
  max?: number | null;
  value: number;
  label: string;
  englishLabel?: string;
  minLevel?: number;
  description?: string;
  unlocksFlags?: string[];
}

export type DerivedFormula =
  | { type: 'SUM_TRACKS'; trackKeys?: string[]; category?: string }
  | { type: 'COUNT_CLAIMED_MILESTONES'; category?: string }
  | { type: 'THRESHOLD_TABLE'; sourceMetric: string; tiers: DerivedThresholdTier[] };

export interface DerivedMetricDef {
  key: string;
  name: string;
  description: string;
  formula: DerivedFormula;
  displayUnit?: string;
  milestones?: MilestoneDef[];
}

export interface ResourceDef {
  key: string;
  name: string;
  description: string;
  baseMax: number;
  dynamicMaxMetric?: string;
  recoveryTrigger: ResourceRecoveryTrigger;
  sharedGroup?: string;
  icon?: string;
}

export interface AbilityResourceCost {
  resourceKey: string;
  amount: number;
  variant?: string;
}

export interface AbilityDef {
  key: string;
  name: string;
  category: string;
  theme?: string;
  tier?: 'basic' | 'advanced' | 'signature' | 'feature' | 'passive';
  actionCost?: string;
  description: string;
  enhancedTier1Desc?: string;
  enhancedTier2Desc?: string;
  condition?: ConditionNode;
  resourceCosts?: AbilityResourceCost[];
  enhancedResourceCosts?: AbilityResourceCost[];
  dailyLimit?: number | null;
  perNpcDailyGroup?: boolean;
  isSignaturePerNpc?: boolean;
  tags?: string[];
}

export interface NpcAbilityDef extends AbilityDef {
  unlockMilestoneKey?: string | null;
  minLevel?: number;
  enhancementCondition?: ConditionNode;
  enhancedTier2Condition?: ConditionNode;
}

export interface NpcCoopConfig {
  abilities: NpcAbilityDef[];
  dailyLimit: number | null;
  dailyLimitIncreases: Array<{ milestoneKey: string; limit: number }>;
  signatureDailyLimit: number | null;
}

export interface NpcDefinition {
  track: TrackDef;
  coop: NpcCoopConfig;
}

export interface ActionDef {
  key: string;
  name: string;
  description: string;
  icon?: string;
  timeCost: number;
  targetType: 'track_category' | 'npc' | 'research_project' | 'retrain' | 'none';
  targetCategory?: string;
  progressAmountVar?: string;
  fixedProgress?: number;
  perTargetWindowLimit?: number | null;
  alsoAdvanceProject?: boolean;
  condition?: ConditionNode;
}

export interface SlotDef {
  key: string;
  name: string;
  slotType: 'build' | 'borrow';
  tier: number;
  minLevel: number;
  maxFeatLevel?: number;
  description: string;
}

export interface NpcThemeTemplateDef {
  key: string;
  code: string;
  name: string;
  description: string;
  trackTemplateKey: string;
  basicAbilityKey: string;
  advancedAbilityKey: string;
  signatureAbilityKey: string;
  suggestedLoreHint?: string;
}

export interface CampaignVariantDef {
  key: string;
  name: string;
  volumes: number;
  termWindowsPerVolume: number;
  unitsPerTermWindow: number;
  vacationUnitsPerVolume: number;
  progressPerAction: number;
  description: string;
}

export interface TermEvaluationTier {
  min: number;
  max?: number | null;
  label: string;
}

export interface ResearchScaleDef {
  key: string;
  name: string;
  requiredProgress: number;
  description: string;
}

export interface RulePackConfig {
  id: string;
  version: string;
  name: string;
  description: string;
  systemTag: string;
  variants: CampaignVariantDef[];
  defaultVariantKey: string;
  variables: Record<string, number | string | boolean>;
  trackCategories: TrackCategoryDef[];
  tracks: TrackDef[];
  derivedMetrics: DerivedMetricDef[];
  resources: ResourceDef[];
  abilities: AbilityDef[];
  actions: ActionDef[];
  slots: SlotDef[];
  npcTemplates: NpcThemeTemplateDef[];
  researchScales: ResearchScaleDef[];
  termEvaluationTiers: TermEvaluationTier[];
  publicCourses?: Array<{ name: string; skills: string[] }>;
  dormitoryOptions?: Array<{ key: string; name: string; focus: string }>;
}

// Runtime snapshot fed into the pure RuleEngine
export interface CharacterEvaluationState {
  characterId: string;
  level: number;
  campaignStage: number;
  variables: Record<string, number | string | boolean>;
  trackProgress: Record<string, number>;
  trackCategoriesByKey: Record<string, string>;
  claimedMilestones: Record<string, boolean>; // key: `${trackKey}:${milestoneKey}`
  pendingApprovalMilestones: Record<string, boolean>;
  revokedMilestones: Record<string, boolean>;
  ownedAbilities: Set<string>;
  resources: Record<string, { current: number; max: number }>;
  flags: Record<string, boolean | string | number>;
  completedEvents: Set<string>;
  occupiedSlots: Record<string, { abilityName: string; grantId: string } | null>;
  derivedMetrics?: Record<string, number>;
}

export interface ConditionEvaluationResult {
  passed: boolean;
  reasons: string[];
}

export interface EvaluatedMilestone {
  trackKey: string;
  milestone: MilestoneDef;
  progress: number;
  status: RewardLifecycleStatus;
  unmetReasons: string[];
  storyEventRequired: boolean;
  storyEventCompleted: boolean;
}

export interface RulePackDiffItem {
  entityType: 'track' | 'milestone' | 'ability' | 'resource' | 'action' | 'slot' | 'derivedMetric';
  key: string;
  changeType: 'added' | 'removed' | 'modified';
  summary: string;
  breakingImpact?: string;
}

export interface MigrationImpactReport {
  fromVersion: string;
  toVersion: string;
  diffs: RulePackDiffItem[];
  affectedCharacterCount: number;
  warnings: string[];
  safeToAutoMigrate: boolean;
}
