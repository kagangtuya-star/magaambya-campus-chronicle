import type {
  CharacterEvaluationState,
  DerivedMetricDef,
  DerivedThresholdTier,
  RulePackConfig,
} from './types';

export interface DerivedMetricResult {
  key: string;
  name: string;
  value: number;
  activeTier?: DerivedThresholdTier;
  nextTier?: DerivedThresholdTier;
  unlockedFlags: string[];
}

export function computeDerivedMetrics(
  rulePack: RulePackConfig,
  state: CharacterEvaluationState
): {
  values: Record<string, number>;
  details: Record<string, DerivedMetricResult>;
  unlockedFlags: string[];
} {
  const values: Record<string, number> = {};
  const details: Record<string, DerivedMetricResult> = {};
  const unlockedFlags: string[] = [];

  // Two passes so THRESHOLD_TABLE metrics can depend on SUM_TRACKS metrics
  const ordered = [
    ...rulePack.derivedMetrics.filter((m) => m.formula.type !== 'THRESHOLD_TABLE'),
    ...rulePack.derivedMetrics.filter((m) => m.formula.type === 'THRESHOLD_TABLE'),
  ];

  for (const metric of ordered) {
    const res = evaluateSingleDerivedMetric(metric, state, values);
    values[metric.key] = res.value;
    details[metric.key] = res;
    unlockedFlags.push(...res.unlockedFlags);
  }

  return { values, details, unlockedFlags };
}

function evaluateSingleDerivedMetric(
  metric: DerivedMetricDef,
  state: CharacterEvaluationState,
  computedSoFar: Record<string, number>
): DerivedMetricResult {
  const formula = metric.formula;

  if (formula.type === 'SUM_TRACKS') {
    let total = 0;
    if (formula.trackKeys && formula.trackKeys.length > 0) {
      for (const tk of formula.trackKeys) {
        total += state.trackProgress[tk] ?? 0;
      }
    } else if (formula.category) {
      for (const [tk, progress] of Object.entries(state.trackProgress)) {
        if (state.trackCategoriesByKey[tk] === formula.category) {
          total += progress;
        }
      }
    }
    return { key: metric.key, name: metric.name, value: total, unlockedFlags: [] };
  }

  if (formula.type === 'COUNT_CLAIMED_MILESTONES') {
    let count = 0;
    for (const [composite, claimed] of Object.entries(state.claimedMilestones)) {
      if (!claimed) continue;
      if (!formula.category) {
        count += 1;
      } else {
        const trackKey = composite.split(':')[0];
        if (state.trackCategoriesByKey[trackKey] === formula.category) {
          count += 1;
        }
      }
    }
    return { key: metric.key, name: metric.name, value: count, unlockedFlags: [] };
  }

  // THRESHOLD_TABLE
  const sourceVal = computedSoFar[formula.sourceMetric] ?? 0;
  const sortedTiers = [...formula.tiers].sort((a, b) => a.min - b.min);
  let activeTier: DerivedThresholdTier | undefined;
  let nextTier: DerivedThresholdTier | undefined;
  const tierFlags: string[] = [];

  for (const tier of sortedTiers) {
    const meetsValue =
      sourceVal >= tier.min && (tier.max == null || sourceVal <= tier.max);
    const meetsLevel = tier.minLevel == null || state.level >= tier.minLevel;

    if (sourceVal >= tier.min && meetsLevel) {
      if (tier.unlocksFlags) tierFlags.push(...tier.unlocksFlags);
      if (meetsValue || tier.max == null) {
        activeTier = tier;
      }
    } else if (!nextTier) {
      nextTier = tier;
    }
  }

  if (!activeTier && sortedTiers.length > 0) {
    // Fallback to highest tier whose min <= sourceVal and minLevel <= state.level
    const eligible = sortedTiers.filter(
      (t) => sourceVal >= t.min && (t.minLevel == null || state.level >= t.minLevel)
    );
    activeTier = eligible[eligible.length - 1] ?? sortedTiers[0];
  }

  if (activeTier) {
    const idx = sortedTiers.indexOf(activeTier);
    if (idx >= 0 && idx + 1 < sortedTiers.length) {
      nextTier = sortedTiers[idx + 1];
    }
  }

  return {
    key: metric.key,
    name: metric.name,
    value: activeTier?.value ?? 0,
    activeTier,
    nextTier,
    unlockedFlags: Array.from(new Set(tierFlags)),
  };
}
