import { z } from 'zod';
import type { ConditionNode, RulePackConfig } from './types';

export const ConditionNodeSchema: z.ZodType<ConditionNode> = z.lazy(() =>
  z.discriminatedUnion('op', [
    z.object({ op: z.literal('ALL'), conditions: z.array(ConditionNodeSchema) }),
    z.object({ op: z.literal('ANY'), conditions: z.array(ConditionNodeSchema) }),
    z.object({ op: z.literal('NOT'), condition: ConditionNodeSchema }),
    z.object({ op: z.literal('LEVEL_GTE'), value: z.number().int().min(0) }),
    z.object({ op: z.literal('LEVEL_LTE'), value: z.number().int().min(0) }),
    z.object({ op: z.literal('TRACK_PROGRESS_GTE'), trackKey: z.string().min(1), value: z.number() }),
    z.object({ op: z.literal('TRACK_PROGRESS_LTE'), trackKey: z.string().min(1), value: z.number() }),
    z.object({ op: z.literal('DERIVED_GTE'), metricKey: z.string().min(1), value: z.number() }),
    z.object({ op: z.literal('DERIVED_LTE'), metricKey: z.string().min(1), value: z.number() }),
    z.object({ op: z.literal('MILESTONE_CLAIMED'), trackKey: z.string().min(1), milestoneKey: z.string().min(1) }),
    z.object({ op: z.literal('HAS_ABILITY'), abilityKey: z.string().min(1) }),
    z.object({ op: z.literal('RESOURCE_GTE'), resourceKey: z.string().min(1), value: z.number() }),
    z.object({
      op: z.literal('FLAG_SET'),
      flag: z.string().min(1),
      expected: z.union([z.boolean(), z.string(), z.number()]).optional(),
    }),
    z.object({ op: z.literal('EVENT_COMPLETED'), eventKey: z.string().min(1) }),
    z.object({ op: z.literal('STAGE_GTE'), value: z.number().int().min(1) }),
    z.object({ op: z.literal('STAGE_LTE'), value: z.number().int().min(1) }),
    z.object({ op: z.literal('STAGE_EQ'), value: z.number().int().min(1) }),
    z.object({ op: z.literal('SLOT_AVAILABLE'), slotKey: z.string().min(1) }),
    z.object({
      op: z.literal('CUSTOM_CHECK'),
      checkType: z.string().min(1),
      params: z.record(z.string(), z.unknown()).optional(),
    }),
  ])
);

export const ResourceRecoveryTriggerSchema = z.enum([
  'daily_prep',
  'window_start',
  'term_start',
  'manual',
]);

export const RewardEffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('GRANT_ABILITY'), abilityKey: z.string().min(1) }),
  z.object({
    type: z.literal('GRANT_CHOICE'),
    choiceGroup: z.string().min(1),
    count: z.number().int().min(1),
    description: z.string(),
    options: z.array(z.string()).optional(),
    fallbackDescription: z.string().optional(),
  }),
  z.object({ type: z.literal('MODIFY_TRACK_PROGRESS'), trackKey: z.string().min(1), delta: z.number() }),
  z.object({
    type: z.literal('MODIFY_RESOURCE'),
    resourceKey: z.string().min(1),
    deltaCurrent: z.number().optional(),
    deltaMax: z.number().optional(),
    setMax: z.number().optional(),
    mode: z.enum(['add', 'max_of']).optional(),
  }),
  z.object({
    type: z.literal('CREATE_RESOURCE_POOL'),
    resourceKey: z.string().min(1),
    name: z.string().min(1),
    max: z.number().min(0),
    recoveryTrigger: ResourceRecoveryTriggerSchema,
    sharedGroup: z.string().optional(),
  }),
  z.object({ type: z.literal('UNLOCK_TRACK'), trackKey: z.string().min(1) }),
  z.object({ type: z.literal('UNLOCK_MILESTONE'), trackKey: z.string().min(1), milestoneKey: z.string().min(1) }),
  z.object({
    type: z.literal('UNLOCK_RESEARCH_SLOT'),
    branchKey: z.string().optional(),
    slotNumber: z.number().int().min(1).optional(),
    costMultiplier: z.number().positive().optional(),
    description: z.string().optional(),
  }),
  z.object({
    type: z.literal('SET_FLAG'),
    flag: z.string().min(1),
    value: z.union([z.boolean(), z.string(), z.number()]),
  }),
  z.object({
    type: z.literal('GRANT_BUILD_SLOT'),
    slotKey: z.string().min(1),
    name: z.string().min(1),
    tier: z.number().int().min(1),
    minLevel: z.number().int().min(1),
    maxFeatLevel: z.number().int().min(1),
  }),
  z.object({
    type: z.literal('QUALIFY_BUILD_SLOT'),
    maxSlotTier: z.number().int().min(1),
    allowedSlotKeys: z.array(z.string().min(1)),
    theme: z.string().optional(),
    allowsAttributeBoost: z.boolean().optional(),
    fallbackDescription: z.string().optional(),
  }),
  z.object({
    type: z.literal('INSTALL_ABILITY_TO_SLOT'),
    slotKey: z.string().min(1),
    abilityKey: z.string().min(1),
    replaceExisting: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('GRANT_BORROW_CATALOG'),
    catalogKey: z.string().min(1),
    catalogName: z.string().min(1),
    maxItems: z.number().int().min(1),
    maxItemLevelFormula: z.string(),
    highTierItems: z.number().int().min(0).optional(),
    highTierCap: z.number().int().min(1).optional(),
    normalCap: z.number().int().min(1).optional(),
  }),
  z.object({
    type: z.literal('MANUAL_SETTLEMENT'),
    title: z.string().min(1),
    instructions: z.string(),
    category: z.string().optional(),
  }),
]);

export const RewardDefSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  requiresApproval: z.boolean().optional(),
  uniqueKey: z.string().optional(),
  effects: z.array(RewardEffectSchema),
});

export const MilestoneDefSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  threshold: z.number().min(0),
  order: z.number().int(),
  description: z.string(),
  minLevel: z.number().int().min(1).optional(),
  requiresApproval: z.boolean().optional(),
  requiresStoryEventKey: z.string().optional(),
  condition: ConditionNodeSchema.optional(),
  rewards: z.array(RewardDefSchema),
});

export const TrackDefSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  englishName: z.string().optional(),
  category: z.string().min(1),
  description: z.string(),
  accentColor: z.string().optional(),
  icon: z.string().optional(),
  maxProgress: z.number().positive().nullable().optional(),
  milestoneCap: z.number().positive().nullable().optional(),
  chapterCaps: z
    .array(z.object({ maxStage: z.number().int().min(1), cap: z.number().min(0) }))
    .optional(),
  sortOrder: z.number().int(),
  isTemplate: z.boolean().optional(),
  lockedByDefault: z.boolean().optional(),
  milestones: z.array(MilestoneDefSchema),
});

export const DerivedMetricDefSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  displayUnit: z.string().optional(),
  formula: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('SUM_TRACKS'),
      trackKeys: z.array(z.string()).optional(),
      category: z.string().optional(),
    }),
    z.object({
      type: z.literal('COUNT_CLAIMED_MILESTONES'),
      category: z.string().optional(),
    }),
    z.object({
      type: z.literal('THRESHOLD_TABLE'),
      sourceMetric: z.string().min(1),
      tiers: z.array(
        z.object({
          min: z.number(),
          max: z.number().nullable().optional(),
          value: z.number(),
          label: z.string(),
          englishLabel: z.string().optional(),
          minLevel: z.number().int().min(1).optional(),
          description: z.string().optional(),
          unlocksFlags: z.array(z.string()).optional(),
        })
      ),
    }),
  ]),
  milestones: z.array(MilestoneDefSchema).optional(),
});

export const ResourceDefSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  baseMax: z.number().min(0),
  dynamicMaxMetric: z.string().optional(),
  recoveryTrigger: ResourceRecoveryTriggerSchema,
  sharedGroup: z.string().optional(),
  icon: z.string().optional(),
});

export const AbilityDefSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  theme: z.string().optional(),
  tier: z.enum(['basic', 'advanced', 'signature', 'feature', 'passive']).optional(),
  actionCost: z.string().optional(),
  description: z.string(),
  enhancedTier1Desc: z.string().optional(),
  enhancedTier2Desc: z.string().optional(),
  condition: ConditionNodeSchema.optional(),
  resourceCosts: z
    .array(z.object({ resourceKey: z.string(), amount: z.number().min(0), variant: z.string().optional() }))
    .optional(),
  enhancedResourceCosts: z
    .array(z.object({ resourceKey: z.string(), amount: z.number().min(0), variant: z.string().optional() }))
    .optional(),
  dailyLimit: z.number().int().positive().nullable().optional(),
  perNpcDailyGroup: z.boolean().optional(),
  isSignaturePerNpc: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
});

export const ActionDefSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  icon: z.string().optional(),
  timeCost: z.number().int().min(0),
  targetType: z.enum(['track_category', 'npc', 'research_project', 'retrain', 'none']),
  targetCategory: z.string().optional(),
  progressAmountVar: z.string().optional(),
  fixedProgress: z.number().optional(),
  perTargetWindowLimit: z.number().int().positive().nullable().optional(),
  alsoAdvanceProject: z.boolean().optional(),
  condition: ConditionNodeSchema.optional(),
});

export const SlotDefSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  slotType: z.enum(['build', 'borrow']),
  tier: z.number().int().min(1),
  minLevel: z.number().int().min(1),
  maxFeatLevel: z.number().int().min(1).optional(),
  description: z.string(),
});

export const RulePackConfigSchema: z.ZodType<RulePackConfig> = z.object({
  id: z.string().min(1),
  version: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  systemTag: z.string().min(1),
  variants: z.array(
    z.object({
      key: z.string().min(1),
      name: z.string().min(1),
      volumes: z.number().int().min(1),
      termWindowsPerVolume: z.number().int().min(1),
      unitsPerTermWindow: z.number().int().min(1),
      vacationUnitsPerVolume: z.number().int().min(0),
      progressPerAction: z.number().min(1),
      description: z.string(),
    })
  ),
  defaultVariantKey: z.string().min(1),
  variables: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  trackCategories: z.array(
    z.object({
      key: z.string().min(1),
      name: z.string().min(1),
      color: z.string().min(1),
      icon: z.string().min(1),
      description: z.string().optional(),
    })
  ),
  tracks: z.array(TrackDefSchema),
  derivedMetrics: z.array(DerivedMetricDefSchema),
  resources: z.array(ResourceDefSchema),
  abilities: z.array(AbilityDefSchema),
  actions: z.array(ActionDefSchema),
  slots: z.array(SlotDefSchema),
  npcTemplates: z.array(
    z.object({
      key: z.string().min(1),
      code: z.string().min(1),
      name: z.string().min(1),
      description: z.string(),
      trackTemplateKey: z.string().min(1),
      basicAbilityKey: z.string().min(1),
      advancedAbilityKey: z.string().min(1),
      signatureAbilityKey: z.string().min(1),
      suggestedLoreHint: z.string().optional(),
    })
  ),
  researchScales: z.array(
    z.object({
      key: z.string().min(1),
      name: z.string().min(1),
      requiredProgress: z.number().min(1),
      description: z.string(),
    })
  ),
  termEvaluationTiers: z.array(
    z.object({
      min: z.number(),
      max: z.number().nullable().optional(),
      label: z.string().min(1),
    })
  ),
  publicCourses: z
    .array(z.object({ name: z.string(), skills: z.array(z.string()) }))
    .optional(),
  dormitoryOptions: z
    .array(z.object({ key: z.string(), name: z.string(), focus: z.string() }))
    .optional(),
});

export function validateRulePack(input: unknown): {
  valid: boolean;
  data?: RulePackConfig;
  errors: string[];
} {
  const parsed = RulePackConfigSchema.safeParse(input);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
    };
  }

  const errors: string[] = [];
  const pack = parsed.data;
  const trackKeys = new Set<string>();
  for (const t of pack.tracks) {
    if (trackKeys.has(t.key)) errors.push(`重复轨道标识: ${t.key}`);
    trackKeys.add(t.key);
    const msKeys = new Set<string>();
    for (const m of t.milestones) {
      if (msKeys.has(m.key)) errors.push(`轨道 ${t.key} 存在重复节点标识: ${m.key}`);
      msKeys.add(m.key);
    }
  }
  const abilityKeys = new Set<string>();
  for (const a of pack.abilities) {
    if (abilityKeys.has(a.key)) errors.push(`重复能力标识: ${a.key}`);
    abilityKeys.add(a.key);
  }
  if (!pack.variants.some((v) => v.key === pack.defaultVariantKey)) {
    errors.push(`默认版本 ${pack.defaultVariantKey} 不在 variants 列表中`);
  }

  return {
    valid: errors.length === 0,
    data: errors.length === 0 ? pack : undefined,
    errors,
  };
}
