import type { NpcAbilityDef, NpcCoopConfig, NpcDefinition, RulePackConfig, TrackDef } from '@/engine/types';

// Compatibility adapter for the original A–F template format. The generic NPC
// evaluator only consumes explicit node bindings and never assumes these keys.
export function createNpcPreset(rulePack: RulePackConfig, themeKey: string | null, name = 'NPC'): NpcDefinition {
  const template = rulePack.npcTemplates.find((t) => t.key === themeKey);
  const sourceTrack = template ? rulePack.tracks.find((t) => t.key === template.trackTemplateKey) : undefined;
  const track: TrackDef = sourceTrack ? structuredClone(sourceTrack) : {
    key: 'npc_draft', name: `${name} 羁绊`, category: 'social', description: '',
    maxProgress: 60, milestoneCap: 60, sortOrder: 10, milestones: [],
  };
  track.name = `${name} 羁绊`;
  track.isTemplate = false;
  const bindings = template ? [
    [template.basicAbilityKey, 'coop_1'],
    [template.advancedAbilityKey, 'coop_3'],
    [template.signatureAbilityKey, 'coop_5'],
  ] : [];
  const abilities: NpcAbilityDef[] = bindings.flatMap(([key, milestoneKey]) => {
    const ability = rulePack.abilities.find((a) => a.key === key);
    if (!ability) return [];
    return [{
      ...structuredClone(ability), unlockMilestoneKey: milestoneKey,
      ...(ability.tier === 'signature' ? { minLevel: 12 } : {}),
      ...(ability.tier === 'basic' && ability.enhancedResourceCosts ? {
        enhancementCondition: { op: 'FLAG_SET' as const, flag: 'coop_enhance_1', expected: true },
        enhancedTier2Condition: { op: 'FLAG_SET' as const, flag: 'coop_enhance_2', expected: true },
      } : {}),
    }];
  });
  return { track, coop: {
    abilities, dailyLimit: 1, signatureDailyLimit: 1,
    dailyLimitIncreases: track.milestones.some((m) => m.key === 'coop_4') ? [{ milestoneKey: 'coop_4', limit: 2 }] : [],
  } };
}

export function resolveNpcDefinition(row: {
  id: string; name: string; themeKey: string | null;
  customTrackConfigJson: string | null; customCoopConfigJson?: string | null;
}, rulePack: RulePackConfig): NpcDefinition {
  const preset = createNpcPreset(rulePack, row.themeKey, row.name);
  const fallbackTrack = rulePack.tracks.find((t) => t.key === 'npc_coop_default') || rulePack.tracks.find((t) => t.category === 'social');
  const track = row.customTrackConfigJson
    ? JSON.parse(row.customTrackConfigJson) as TrackDef
    : !rulePack.npcTemplates.some((t) => t.key === row.themeKey) && fallbackTrack ? { ...fallbackTrack, name: `${row.name} 羁绊` } : preset.track;
  return {
    track: { ...track, key: `npc:${row.id}`, category: 'social', isTemplate: false },
    coop: row.customCoopConfigJson ? JSON.parse(row.customCoopConfigJson) as NpcCoopConfig : preset.coop,
  };
}
