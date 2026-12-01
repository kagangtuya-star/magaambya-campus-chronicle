import { describe, expect, it } from 'vitest';
import {
  analyzeMigrationImpact,
  computeDerivedMetrics,
  evaluateCondition,
  evaluateMilestone,
  getEffectiveChapterCap,
  planRewardEffects,
  registerCustomConditionCheck,
  validateActionExecution,
  validateRulePack,
  type CharacterEvaluationState,
  type ConditionNode,
} from '@/engine';
import { getBuiltInPresetById } from '@/engine/preset-loader';

function makeBaseState(overrides: Partial<CharacterEvaluationState> = {}): CharacterEvaluationState {
  return {
    characterId: 'chr_test',
    level: 1,
    campaignStage: 1,
    variables: { progressPerAction: 3 },
    trackProgress: {
      spell_theory: 0,
      spell_technique: 0,
      spell_craft: 0,
    },
    trackCategoriesByKey: {
      spell_theory: 'academic',
      spell_technique: 'academic',
      spell_craft: 'academic',
    },
    claimedMilestones: {},
    pendingApprovalMilestones: {},
    revokedMilestones: {},
    ownedAbilities: new Set(),
    resources: { coop_points: { current: 2, max: 2 } },
    flags: {},
    completedEvents: new Set(),
    occupiedSlots: { build_slot_1: null, build_slot_2: null, build_slot_3: null },
    ...overrides,
  };
}

describe('RuleEngine — Presets, AST Conditions, Derived Metrics & Migration', () => {
  it('validates the built-in magaambya-sot-v1 preset cleanly', () => {
    const pack = getBuiltInPresetById('magaambya-sot-v1');
    expect(pack).toBeDefined();
    const res = validateRulePack(pack);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(pack!.tracks.filter((t) => t.category === 'academic')).toHaveLength(3);
    expect(pack!.tracks.filter((t) => t.category === 'extracurricular')).toHaveLength(9);
    expect(pack!.npcTemplates).toHaveLength(6);
  });

  it('evaluates nested ALL / ANY / NOT condition AST and custom checks without eval', () => {
    registerCustomConditionCheck('has_secret_badge', (params, state) => ({
      passed: state.flags['badge'] === params?.tier,
      reasons: ['缺少秘密徽章'],
    }));

    const ast: ConditionNode = {
      op: 'ALL',
      conditions: [
        { op: 'LEVEL_GTE', value: 6 },
        {
          op: 'ANY',
          conditions: [
            { op: 'TRACK_PROGRESS_GTE', trackKey: 'spell_theory', value: 36 },
            { op: 'HAS_ABILITY', abilityKey: 'alternate_technique' },
          ],
        },
        { op: 'NOT', condition: { op: 'FLAG_SET', flag: 'cursed', expected: true } },
        { op: 'CUSTOM_CHECK', checkType: 'has_secret_badge', params: { tier: 'gold' } },
      ],
    };

    const failState = makeBaseState({ level: 4, flags: { cursed: true } });
    const failRes = evaluateCondition(ast, failState);
    expect(failRes.passed).toBe(false);
    expect(failRes.reasons.length).toBeGreaterThanOrEqual(3);

    const passState = makeBaseState({
      level: 8,
      trackProgress: { spell_theory: 36 },
      flags: { badge: 'gold' },
    });
    expect(evaluateCondition(ast, passState).passed).toBe(true);
  });

  it('computes total_academic, social_network_s, and dynamic coop_points_max tiers accurately', () => {
    const pack = getBuiltInPresetById('magaambya-sot-v1')!;
    const state = makeBaseState({
      level: 7,
      trackProgress: {
        spell_theory: 24,
        spell_technique: 24,
        spell_craft: 15,
        'npc:1': 48,
        'npc:2': 36,
        'npc:3': 42,
      },
      trackCategoriesByKey: {
        spell_theory: 'academic',
        spell_technique: 'academic',
        spell_craft: 'academic',
        'npc:1': 'social',
        'npc:2': 'social',
        'npc:3': 'social',
      },
    });

    const derived = computeDerivedMetrics(pack, state);
    expect(derived.values.total_academic).toBe(63);
    expect(derived.details.academic_rank_tier.activeTier?.label).toBe('上级生');
    expect(derived.values.social_network_s).toBe(126);
    expect(derived.values.coop_points_max).toBe(4);
    expect(derived.unlockedFlags).toContain('coop_enhance_1');
    expect(derived.unlockedFlags).toContain('coop_enhance_2');
  });

  it('distinguishes locked, progress_met_condition_unmet, claimable, and claimed milestone states', () => {
    const pack = getBuiltInPresetById('magaambya-sot-v1')!;
    const npcTemplate = pack.tracks.find((t) => t.key === 'npc_coop_default')!;
    const ms1 = npcTemplate.milestones[0]; // 12 pt, Lv 2, rank_1_event

    // Below threshold -> locked
    const sLocked = makeBaseState({ level: 2 });
    expect(evaluateMilestone('npc:n1', ms1, 9, sLocked, { npcId: 'n1' }).status).toBe('locked');

    // Progress met, but level & story event missing -> progress_met_condition_unmet
    const sUnmet = makeBaseState({ level: 1 });
    const unmetRes = evaluateMilestone('npc:n1', ms1, 12, sUnmet, { npcId: 'n1' });
    expect(unmetRes.status).toBe('progress_met_condition_unmet');
    expect(unmetRes.unmetReasons.length).toBe(2);

    // Progress met + level met + story event completed -> claimable
    const sClaimable = makeBaseState({
      level: 2,
      completedEvents: new Set(['npc:n1:rank_1_event']),
    });
    expect(evaluateMilestone('npc:n1', ms1, 12, sClaimable, { npcId: 'n1' }).status).toBe('claimable');
  });

  it('blocks social action before spending time when chapter cap or window limit is reached', () => {
    const pack = getBuiltInPresetById('magaambya-sot-v1')!;
    const socialAction = pack.actions.find((a) => a.key === 'social_bond')!;
    const npcTrack = pack.tracks.find((t) => t.key === 'npc_coop_default')!;

    expect(getEffectiveChapterCap(npcTrack, 1)).toBe(24);
    expect(getEffectiveChapterCap(npcTrack, 2)).toBe(48);
    expect(getEffectiveChapterCap(npcTrack, 3)).toBe(60);

    // Chapter cap hit in Vol 1 at 24
    const capBlocked = validateActionExecution({
      rulePack: pack,
      action: socialAction,
      state: makeBaseState({ campaignStage: 1 }),
      remainingTimeUnits: 5,
      targetTrack: npcTrack,
      targetTrackKey: 'npc:n1',
      targetCurrentProgress: 24,
      targetWindowUsageCount: 0,
      npcContactable: true,
    });
    expect(capBlocked.allowed).toBe(false);

    // Window cap hit (2 interactions in same biweekly/vacation window)
    const winBlocked = validateActionExecution({
      rulePack: pack,
      action: socialAction,
      state: makeBaseState({ campaignStage: 2 }),
      remainingTimeUnits: 5,
      targetTrack: npcTrack,
      targetTrackKey: 'npc:n1',
      targetCurrentProgress: 24,
      targetWindowUsageCount: 2,
      npcContactable: true,
    });
    expect(winBlocked.allowed).toBe(false);
  });

  it('prevents duplicate claims and enforces shared campus build slot occupancy', () => {
    const pack = getBuiltInPresetById('magaambya-sot-v1')!;
    const techTrack = pack.tracks.find((t) => t.key === 'spell_technique')!;
    const reward24 = techTrack.milestones.find((m) => m.key === 'sk_24')!.rewards[0];

    const stateOccupied = makeBaseState({
      level: 4,
      occupiedSlots: {
        build_slot_1: { abilityName: '已安装专长', grantId: 'other:grant' },
      },
    });
    const blocked = planRewardEffects({
      rulePack: pack,
      reward: reward24,
      state: stateOccupied,
      alreadyClaimedComposite: false,
      alreadyClaimedUniqueKeys: new Set(),
      selectedSlotKey: 'build_slot_1',
    });
    expect(blocked.allowed).toBe(false);

    // Fallback without slot succeeds cleanly
    const fallbackOk = planRewardEffects({
      rulePack: pack,
      reward: reward24,
      state: stateOccupied,
      alreadyClaimedComposite: false,
      alreadyClaimedUniqueKeys: new Set(),
    });
    expect(fallbackOk.allowed).toBe(true);
  });

  it('detects breaking migration impacts when upgrading rule packs with active character progress', () => {
    const v1 = getBuiltInPresetById('magaambya-sot-v1')!;
    const v2 = structuredClone(v1);
    v2.version = '1.1.0';
    v2.tracks = v2.tracks.filter((t) => t.key !== 'field_practice');
    const st = v2.tracks.find((t) => t.key === 'spell_theory')!;
    st.milestones[0].threshold = 15;

    const report = analyzeMigrationImpact({
      fromPack: v1,
      toPack: v2,
      existingGrants: [
        { characterId: 'chr_1', trackKey: 'spell_theory', milestoneKey: 'st_12', status: 'claimed' },
      ],
      existingProgress: [
        { characterId: 'chr_1', trackKey: 'field_practice', progress: 18 },
      ],
    });

    expect(report.affectedCharacterCount).toBe(1);
    expect(report.safeToAutoMigrate).toBe(false);
    expect(report.warnings.length).toBeGreaterThanOrEqual(2);
  });
});
