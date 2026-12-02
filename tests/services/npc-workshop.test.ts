import Database from 'better-sqlite3';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { ensureSchemaInitialized, getDb, INITIAL_MIGRATION_SQL, resetGlobalDbForTests } from '@/db';
import { abilityUsageLogs, characterEventCompletions, characters, npcEvents, npcs, resourcePools, rewardGrants } from '@/db/schema';
import type { NpcCoopConfig, TrackDef } from '@/engine/types';
import { devLoginAsPersona } from '@/services/auth.service';
import { addOrUpdateCampaignMember, createCampaign } from '@/services/campaign.service';
import { createCharacter, getCampaignWorkspace } from '@/services/character.service';
import { gmAdjustTrackProgress } from '@/services/action.service';
import { createNpc, setCharacterStoryEventCompletion, updateNpc } from '@/services/npc.service';
import { previewNpcUpdate, saveNpcUpdate } from '@/services/npc-config.service';
import { invokeCharacterAbility } from '@/services/ability.service';
import { claimMilestoneReward, gmReviewRewardGrant } from '@/services/reward.service';
import { executeDailyPrep } from '@/services/resource.service';
import { applyCampaignRuleUpgrade } from '@/services/rulepack.service';

beforeEach(() => {
  resetGlobalDbForTests();
  process.env.DATABASE_PATH = ':memory:';
  process.env.SEALCHAT_DEV_MODE = 'true';
});
afterAll(() => resetGlobalDbForTests());

function setup(withCharacter = true) {
  const gm = devLoginAsPersona({ sub: 'npc_gm', username: 'npc_gm', nickname: '工坊 GM' }).user;
  const player = devLoginAsPersona({ sub: 'npc_player', username: 'npc_player', nickname: '玩家' }).user;
  const campaign = createCampaign({ userId: gm.id, name: 'NPC 工坊测试', rulePackSlug: 'magaambya-sot-v1', variantKey: 'standard_4vol' });
  addOrUpdateCampaignMember(campaign.id, gm.id, player.username, 'player');
  const character = withCharacter ? createCharacter({ campaignId: campaign.id, actorUserId: gm.id, ownerUserId: player.id, name: '测试角色', level: 12 }) : null;
  const workspace = () => getCampaignWorkspace(campaign.id, gm, character?.id);
  return { gm, player, campaign, character, workspace, rulePack: workspace().rulePack };
}

function customDefinition() {
  const track: TrackDef = {
    key: 'draft', name: '星图羁绊', category: 'social', description: '独立轨道',
    maxProgress: 100, sortOrder: 10, milestones: [{
      key: 'meeting', title: '星图相识', threshold: 18, order: 1, minLevel: 2,
      requiresStoryEventKey: 'star_story', description: '完成星图剧情',
      rewards: [{ key: 'meeting_reward', name: '星图奖励', description: '登记奖励', effects: [{ type: 'MANUAL_SETTLEMENT', title: '星图奖励', instructions: '由 GM 结算' }] }],
    }],
  };
  const coop: NpcCoopConfig = {
    dailyLimit: 3, signatureDailyLimit: 1, dailyLimitIncreases: [],
    abilities: [{ key: 'star_lens', name: '星图指引', category: 'coop', tier: 'feature', description: '观察星空获得指引',
      unlockMilestoneKey: 'meeting', minLevel: 3, resourceCosts: [{ resourceKey: 'coop_points', amount: 1 }],
      enhancedResourceCosts: [{ resourceKey: 'coop_points', amount: 2 }], enhancedTier1Desc: '更清晰的指引',
      enhancementCondition: { op: 'LEVEL_GTE', value: 3 }, dailyLimit: 2,
    }],
  };
  return { track, coop };
}

function createCustom(ctx: ReturnType<typeof setup>) {
  const definition = customDefinition();
  const npc = createNpc({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, name: '星尘',
    customTrackConfig: definition.track, customCoopConfig: definition.coop });
  const state = () => ctx.workspace().npcs.find((n) => n.id === npc.id)!;
  const adjust = (delta: number) => gmAdjustTrackProgress({ campaignId: ctx.campaign.id, characterId: ctx.character!.id, trackKey: `npc:${npc.id}`, delta, reason: '测试', actorUserId: ctx.gm.id });
  const claim = () => claimMilestoneReward({ campaignId: ctx.campaign.id, characterId: ctx.character!.id, trackKey: `npc:${npc.id}`, milestoneKey: 'meeting', rewardKey: 'meeting_reward', actorUserId: ctx.player.id });
  const story = () => setCharacterStoryEventCompletion({ campaignId: ctx.campaign.id, characterId: ctx.character!.id, npcId: npc.id, eventKey: 'star_story', completed: true, actorUserId: ctx.player.id });
  const invoke = (abilityKey = 'star_lens', useEnhanced = false) => invokeCharacterAbility({ campaignId: ctx.campaign.id, characterId: ctx.character!.id, npcId: npc.id, abilityKey, useEnhanced, actorUserId: ctx.player.id });
  return { npc, definition, state, adjust, claim, story, invoke };
}

describe('NPC independent workshop configuration', () => {
  it('shows editable NPCs before a character exists and creates a truly blank preset', () => {
    const ctx = setup(false);
    const npc = createNpc({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, name: '空白 NPC', themeKey: null });
    const state = ctx.workspace().npcs.find((n) => n.id === npc.id)!;
    expect(state.track.milestones).toEqual([]);
    expect(state.coopConfig.abilities).toEqual([]);
    expect(state.configRevision).toBe(0);
    expect(state.track.key).toBe(`npc:${npc.id}`);
    updateNpc(ctx.campaign.id, npc.id, ctx.gm.id, { name: '已编辑' });
    expect(ctx.workspace().npcs[0].name).toBe('已编辑');
  });

  it('isolates same-template NPCs and snapshots new NPCs while preserving legacy template fallback', () => {
    const ctx = setup(false);
    const a = createNpc({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, name: '星尘甲', themeKey: 'coop_theme_a' });
    const b = createNpc({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, name: '星尘乙', themeKey: 'coop_theme_a' });
    const legacy = createNpc({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, name: '旧 NPC', themeKey: 'coop_theme_a' });
    getDb().update(npcs).set({ customTrackConfigJson: null, customCoopConfigJson: null }).where(eq(npcs.id, legacy.id)).run();
    const custom = structuredClone(ctx.workspace().npcs.find((n) => n.id === a.id)!.coopConfig);
    custom.abilities[0].name = '星尘专属';
    updateNpc(ctx.campaign.id, a.id, ctx.gm.id, { customCoopConfig: custom });
    expect(ctx.workspace().npcs.find((n) => n.id === b.id)!.abilities[0].name).toBe('课前提纲');
    const nextPack = structuredClone(ctx.rulePack);
    nextPack.abilities.find((ab) => ab.key === 'coop_a_basic')!.name = '更新后的模板';
    applyCampaignRuleUpgrade({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, nextConfigRaw: nextPack });
    const result = ctx.workspace();
    expect(result.npcs.find((n) => n.id === a.id)!.abilities[0].name).toBe('星尘专属');
    expect(result.npcs.find((n) => n.id === b.id)!.abilities[0].name).toBe('课前提纲');
    expect(result.npcs.find((n) => n.id === legacy.id)!.abilities[0].name).toBe('更新后的模板');
  });

  it('uses custom milestone claims, story gates, conditions and matching player/server resource costs', () => {
    const ctx = setup();
    const custom = createCustom(ctx);
    custom.adjust(18);
    expect(custom.state().milestones[0].status).toBe('progress_met_condition_unmet');
    expect(custom.state().abilities[0].unlocked).toBe(false);
    expect(() => custom.invoke()).toThrow(/需领取节点/);
    custom.story();
    custom.claim();
    custom.adjust(54); // S=72 gives 3 daily coop points.
    executeDailyPrep({ campaignId: ctx.campaign.id, characterId: ctx.character!.id, userId: ctx.player.id, derivedValues: { coop_points_max: 3 } });
    expect(custom.state().abilities[0]).toMatchObject({ unlocked: true, canInvoke: true, canInvokeEnhanced: true, enhancedCost: 2 });
    custom.invoke('star_lens', true);
    expect(ctx.workspace().resources.find((r) => r.key === 'coop_points')!.current).toBe(1);
    custom.invoke();
    expect(custom.state().abilities[0].canInvoke).toBe(false);
    expect(() => custom.invoke()).toThrow(/能力今日调用次数/);
    executeDailyPrep({ campaignId: ctx.campaign.id, characterId: ctx.character!.id, userId: ctx.player.id, derivedValues: { coop_points_max: 3 } });
    expect(custom.state().dailyCoopCallsUsed).toBe(0);
    expect(custom.state().abilities[0].canInvokeEnhanced).toBe(true);
  });

  it('rejects abilities belonging to another NPC and enhanced calls without an enhanced definition', () => {
    const ctx = setup();
    const custom = createCustom(ctx);
    expect(() => custom.invoke('coop_a_basic')).toThrow(/未配置此能力/);
    const coop = structuredClone(custom.state().coopConfig);
    coop.abilities[0] = { ...coop.abilities[0], unlockMilestoneKey: null, resourceCosts: [], enhancedResourceCosts: undefined };
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(() => custom.invoke('star_lens', true)).toThrow(/尚未开放强化/);
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { contactable: false });
    expect(custom.state().abilities[0].canInvoke).toBe(false);
    expect(() => custom.invoke()).toThrow(/不可联络/);
  });

  it('previews without writing, retains claims/story/usage and archives changed reward snapshots', () => {
    const ctx = setup();
    const custom = createCustom(ctx);
    custom.adjust(18); custom.story(); const grant = custom.claim();
    const originalGrant = getDb().select().from(rewardGrants).where(eq(rewardGrants.id, grant.id)).get()!;
    const coop = structuredClone(custom.state().coopConfig);
    coop.abilities[0].resourceCosts = [];
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    custom.invoke();
    const track = structuredClone(custom.state().track);
    track.maxProgress = 10; track.milestones[0].threshold = 8;
    track.milestones[0].title = '重新编写的相识';
    track.milestones[0].rewards[0].effects = [{ type: 'MODIFY_RESOURCE', resourceKey: 'coop_points', deltaMax: 99 }];
    const patch = { customTrackConfig: track, expectedRevision: custom.state().configRevision };
    const preview = previewNpcUpdate(ctx.campaign.id, custom.npc.id, ctx.gm.id, patch);
    expect(preview.affectedCharacters[0]).toMatchObject({ progress: 18, historicalGrants: 1 });
    expect(preview.warnings.join()).toMatch(/超过新上限/);
    expect(custom.state().track.maxProgress).toBe(100);
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, patch);
    expect(custom.state()).toMatchObject({ progress: 18, dailyCoopCallsUsed: 1 });
    expect(custom.state().events[0]).toMatchObject({ completedForCharacter: true, milestoneThreshold: 8 });
    const preserved = getDb().select().from(rewardGrants).where(eq(rewardGrants.id, grant.id)).get()!;
    expect(preserved.effectsSnapshotJson).toBe(originalGrant.effectsSnapshotJson);
    expect(preserved.legacyRuleVersion).toMatch(/^npc:/);
    expect(() => custom.claim()).toThrow(/不可重复领取/);
    expect(() => updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, patch)).toThrow(/已被更新/);
  });

  it('removes nodes without deleting historical grants/events/completions and can restore stable keys', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    custom.adjust(18); custom.story(); custom.claim();
    const track = structuredClone(custom.state().track);
    const coop = structuredClone(custom.state().coopConfig);
    track.milestones = []; coop.abilities[0].unlockMilestoneKey = null;
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customTrackConfig: track, customCoopConfig: coop });
    expect(custom.state().events).toEqual([]);
    expect(getDb().select().from(npcEvents).all()).toHaveLength(1);
    expect(getDb().select().from(characterEventCompletions).all()).toHaveLength(1);
    expect(getDb().select().from(rewardGrants).all()).toHaveLength(1);
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customTrackConfig: custom.definition.track, customCoopConfig: custom.definition.coop });
    expect(custom.state().milestones[0].status).toBe('claimed');
    expect(custom.state().events[0].completedForCharacter).toBe(true);
  });

  it('keeps signature and shared daily usage after ability replacement and config edits', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    const coop = structuredClone(custom.state().coopConfig);
    coop.dailyLimit = 2;
    coop.abilities = [{ ...coop.abilities[0], key: 'sig_one', unlockMilestoneKey: null, resourceCosts: [], isSignaturePerNpc: true }];
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    custom.invoke('sig_one');
    getDb().update(abilityUsageLogs).set({ abilitySnapshotJson: null }).run(); // Legacy call before snapshot support.
    coop.abilities[0].key = 'sig_two';
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(custom.state().dailySignatureUsed).toBe(true);
    expect(() => custom.invoke('sig_two')).toThrow(/签名协力次数/);
    coop.signatureDailyLimit = null; coop.abilities[0].isSignaturePerNpc = false;
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    custom.invoke('sig_two');
    coop.abilities[0].key = 'sig_three';
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(custom.state().dailyCoopCallsUsed).toBe(2);
    expect(() => custom.invoke('sig_three')).toThrow(/NPC 今日调用次数/);
  });

  it('freezes both effective config halves on the first legacy customization', () => {
    const ctx = setup(false);
    const npc = createNpc({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, name: '旧模板 NPC', themeKey: 'coop_theme_a' });
    getDb().update(npcs).set({ customTrackConfigJson: null, customCoopConfigJson: null }).where(eq(npcs.id, npc.id)).run();
    const coop = structuredClone(ctx.workspace().npcs[0].coopConfig);
    coop.abilities[0].name = '独立能力';
    updateNpc(ctx.campaign.id, npc.id, ctx.gm.id, { customCoopConfig: coop });
    const pack = structuredClone(ctx.rulePack);
    pack.tracks.find((t) => t.key === 'npc_coop_default')!.milestones[0].threshold = 15;
    applyCampaignRuleUpgrade({ campaignId: ctx.campaign.id, actorUserId: ctx.gm.id, nextConfigRaw: pack });
    expect(ctx.workspace().npcs[0].track.milestones[0].threshold).toBe(12);
    expect(ctx.workspace().npcs[0].abilities[0].name).toBe('独立能力');
  });

  it('enforces extra level and enhancement conditions using the actual NPC track context', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    custom.adjust(18); custom.story(); custom.claim();
    const coop = structuredClone(custom.state().coopConfig);
    coop.abilities[0] = { ...coop.abilities[0], resourceCosts: [], enhancedResourceCosts: [], minLevel: 13,
      condition: { op: 'MILESTONE_CLAIMED', trackKey: '$SELF', milestoneKey: 'meeting' }, enhancementCondition: { op: 'LEVEL_GTE', value: 13 } };
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(custom.state().abilities[0].unlocked).toBe(false);
    expect(() => custom.invoke()).toThrow(/13 级/);
    coop.abilities[0].minLevel = 1;
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(custom.state().abilities[0]).toMatchObject({ canInvoke: true, canInvokeEnhanced: false });
    expect(() => custom.invoke('star_lens', true)).toThrow(/尚未开放强化/);
  });

  it('supports reward alternatives, validates configured choices and binds self-track effects to the NPC', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    const track = structuredClone(custom.state().track);
    track.milestones[0].rewards.push({ key: 'alternative', name: '备选奖励', description: '选择主题并推进本轨道', effects: [
      { type: 'GRANT_CHOICE', choiceGroup: 'theme', count: 1, description: '选择主题', options: ['星图', '雨林'] },
      { type: 'MODIFY_TRACK_PROGRESS', trackKey: '$SELF', delta: 2 },
    ] });
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customTrackConfig: track });
    custom.adjust(18); custom.story();
    const claim = (selectedOption: string) => claimMilestoneReward({ campaignId: ctx.campaign.id, characterId: ctx.character!.id,
      trackKey: `npc:${custom.npc.id}`, milestoneKey: 'meeting', rewardKey: 'alternative', selectedOption, actorUserId: ctx.player.id });
    expect(() => claim('不存在的选项')).toThrow(/允许的内容/);
    const grant = claim('星图');
    expect(custom.state().progress).toBe(20);
    expect(getDb().select().from(rewardGrants).where(eq(rewardGrants.id, grant.id)).get()!.effectsSnapshotJson).toContain(`npc:${custom.npc.id}`);
    expect(() => custom.claim()).toThrow(/不可重复领取/);
  });

  it('validates references and malformed patches, rejects non-GM access and cross-campaign editing', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    const coop = structuredClone(custom.state().coopConfig);
    coop.abilities[0].unlockMilestoneKey = 'missing';
    expect(() => updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop })).toThrow(/节点不存在/);
    coop.abilities[0].unlockMilestoneKey = null;
    coop.abilities[0].resourceCosts = [{ resourceKey: 'unknown', amount: 1 }];
    expect(() => updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop })).toThrow(/资源不存在/);
    expect(() => saveNpcUpdate(ctx.campaign.id, custom.npc.id, ctx.gm.id, { name: '  ' })).toThrow(/参数无效/);
    expect(() => saveNpcUpdate(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customTrackConfig: { milestones: 'invalid' } })).toThrow(/参数无效/);
    expect(() => previewNpcUpdate(ctx.campaign.id, custom.npc.id, ctx.player.id, { name: '非法' })).toThrow(/GM 权限/);
    expect(() => updateNpc(ctx.campaign.id, custom.npc.id, ctx.player.id, { name: '非法' })).toThrow(/GM 权限/);
    const other = createCampaign({ userId: ctx.gm.id, name: '另一战役', rulePackSlug: 'magaambya-sot-v1', variantKey: 'standard_4vol' });
    expect(() => updateNpc(other.id, custom.npc.id, ctx.gm.id, { name: '跨战役' })).toThrow(/未找到 NPC/);
    expect(custom.state().configRevision).toBe(0);
  });

  it('checks summed duplicate-resource costs before any deduction and allows zero-cost abilities', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    custom.adjust(72);
    executeDailyPrep({ campaignId: ctx.campaign.id, characterId: ctx.character!.id, userId: ctx.player.id, derivedValues: { coop_points_max: 3 } });
    const coop = structuredClone(custom.state().coopConfig);
    coop.abilities[0].unlockMilestoneKey = null;
    coop.abilities[0].resourceCosts = [{ resourceKey: 'coop_points', amount: 2 }, { resourceKey: 'coop_points', amount: 2 }];
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(custom.state().abilities[0].canInvoke).toBe(false);
    expect(() => custom.invoke()).toThrow(/资源.*不足/);
    expect(getDb().select().from(resourcePools).where(and(eq(resourcePools.characterId, ctx.character!.id), eq(resourcePools.resourceKey, 'coop_points'))).get()!.current).toBe(3);
    expect(getDb().select().from(abilityUsageLogs).all()).toHaveLength(0);
    coop.abilities[0].resourceCosts = [];
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(custom.state().abilities[0].coopCost).toBe(0);
    custom.invoke();
  });

  it('applies declared node-based daily-limit increases without fixed coop node keys', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    const coop = structuredClone(custom.state().coopConfig);
    coop.dailyLimit = 0; coop.dailyLimitIncreases = [{ milestoneKey: 'meeting', limit: 4 }];
    coop.abilities[0].unlockMilestoneKey = null; coop.abilities[0].resourceCosts = [];
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customCoopConfig: coop });
    expect(() => custom.invoke()).toThrow(/今日调用次数/);
    custom.adjust(18); custom.story(); custom.claim();
    expect(custom.state().dailyCoopCallsMax).toBe(4);
    custom.invoke();
  });

  it('approves the original reward snapshot after its node definition is edited or removed', () => {
    const ctx = setup(); const custom = createCustom(ctx);
    const track = structuredClone(custom.state().track);
    track.milestones[0].requiresApproval = true;
    track.milestones[0].rewards[0].effects = [{ type: 'SET_FLAG', flag: 'original_reward', value: true }];
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customTrackConfig: track });
    custom.adjust(18); custom.story(); const grant = custom.claim();
    expect(grant.status).toBe('pending_approval');
    track.milestones[0].rewards[0].effects = [{ type: 'SET_FLAG', flag: 'replacement_reward', value: true }];
    updateNpc(ctx.campaign.id, custom.npc.id, ctx.gm.id, { customTrackConfig: track });
    gmReviewRewardGrant({ campaignId: ctx.campaign.id, grantId: grant.id, approve: true, actorUserId: ctx.gm.id });
    const char = getDb().select().from(characters).where(eq(characters.id, ctx.character!.id)).get()!;
    expect(JSON.parse(char.flagsJson)).toMatchObject({ original_reward: true });
    expect(JSON.parse(char.flagsJson).replacement_reward).toBeUndefined();
  });

  it('upgrades existing SQLite databases idempotently without removing NPC records', () => {
    const sqlite = new Database(':memory:');
    try {
      sqlite.exec(INITIAL_MIGRATION_SQL.replace('  custom_coop_config_json TEXT,\n', '').replace('  config_revision INTEGER NOT NULL DEFAULT 0,\n', '').replace(',\n  ability_snapshot_json TEXT', ''));
      sqlite.prepare('INSERT INTO users (id, username, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('old_gm', 'old_gm', 'GM', '2026', '2026');
      sqlite.prepare('INSERT INTO campaigns (id, name, variant_key, rule_pack_id, rule_version, active_rule_config_json, created_by_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('old_campaign', '旧战役', 'standard', 'preset', '1', '{}', 'old_gm', '2026', '2026');
      sqlite.prepare("INSERT INTO npcs (id, campaign_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run('old_npc', 'old_campaign', '旧 NPC', '2026', '2026');
      ensureSchemaInitialized(sqlite); ensureSchemaInitialized(sqlite);
      expect(sqlite.prepare('SELECT name, config_revision, custom_coop_config_json FROM npcs').get()).toEqual({ name: '旧 NPC', config_revision: 0, custom_coop_config_json: null });
      expect((sqlite.pragma('table_info(ability_usage_logs)') as Array<{ name: string }>).some((c) => c.name === 'ability_snapshot_json')).toBe(true);
    } finally { sqlite.close(); }
  });
});
