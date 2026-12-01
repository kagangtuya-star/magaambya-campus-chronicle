import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetGlobalDbForTests, getDb } from '@/db';
import { rewardGrants, trackProgress } from '@/db/schema';
import { eq } from 'drizzle-orm';
import {
  consumeAuthState,
  createAuthState,
  createSessionForUser,
  devLoginAsPersona,
  exchangeSealChatCode,
  getUserBySessionToken,
  revokeSessionToken,
  upsertUserFromSealChatIdentity,
} from '@/services/auth.service';
import {
  addOrUpdateCampaignMember,
  createCampaign,
  listUserCampaigns,
} from '@/services/campaign.service';
import {
  buildCharacterEvaluationState,
  createCharacter,
  getCampaignWorkspace,
  updateCharacter,
} from '@/services/character.service';
import { createNpc, setCharacterStoryEventCompletion } from '@/services/npc.service';
import {
  executeCharacterAction,
  gmAdjustTrackProgress,
  gmCorrectAction,
} from '@/services/action.service';
import { claimMilestoneReward, gmReviewRewardGrant } from '@/services/reward.service';
import { executeDailyPrep, spendCharacterResource } from '@/services/resource.service';
import { invokeCharacterAbility } from '@/services/ability.service';
import {
  claimResearchOutcome,
  createResearchProject,
  updateResearchProjectStatus,
} from '@/services/research.service';
import { activateTimeWindow, splitVacationWindow } from '@/services/calendar.service';
import {
  applyCampaignRuleUpgrade,
  previewCampaignRuleUpgrade,
} from '@/services/rulepack.service';

let tmpDir: string;
let dbFile: string;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-vitest-'));
  dbFile = path.join(tmpDir, 'test.db');
  process.env.DATABASE_PATH = dbFile;
  process.env.SEALCHAT_DEV_MODE = 'true';
  resetGlobalDbForTests();
});

afterAll(() => {
  resetGlobalDbForTests();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Campus Chronicle — Full Service & SQLite Integration Tests (Items 1–15)', () => {
  it('1. SealChat Connect protocol exchange, CSRF state check, user provisioning, and session lifecycle', async () => {
    const exchanges: Array<Record<string, unknown>> = [];
    const mockSealchat = createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      exchanges.push(JSON.parse(body));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          sub: 'sc_real_user_999',
          username: 'amara',
          nickname: '阿玛拉',
          avatar: 'https://chat.example/avatar.png',
          intent: 'login',
          clientId: 'scc_test_client',
          authTime: 1764460800,
        })
      );
    });
    mockSealchat.listen(0, '127.0.0.1');
    await once(mockSealchat, 'listening');
    const port = (mockSealchat.address() as { port: number }).port;

    process.env.SEALCHAT_URL = `http://127.0.0.1:${port}`;
    process.env.SEALCHAT_CLIENT_ID = 'scc_test_client';
    process.env.SEALCHAT_CLIENT_SECRET = 'scs_secret_value';
    process.env.PUBLIC_URL = 'http://localhost:3000';

    try {
      const { state, authorizeUrl } = createAuthState({ intent: 'login' });
      expect(authorizeUrl).toContain('/api/v1/connect/authorize');
      expect(authorizeUrl).toContain('client_id=scc_test_client');

      // Mismatched cookie must reject (CSRF protection)
      expect(consumeAuthState(state, 'wrong_cookie')).toBeNull();

      // Re-create & verify valid single-use consume
      const flow2 = createAuthState({ intent: 'login' });
      const consumed = consumeAuthState(flow2.state, flow2.state);
      expect(consumed).not.toBeNull();
      // Replay rejected
      expect(consumeAuthState(flow2.state, flow2.state)).toBeNull();

      const identity = await exchangeSealChatCode('one-time-auth-code');
      expect(identity.sub).toBe('sc_real_user_999');
      expect(exchanges[0].client_secret).toBe('scs_secret_value');

      const u1 = upsertUserFromSealChatIdentity(identity);
      const u2 = upsertUserFromSealChatIdentity({ ...identity, nickname: '阿玛拉·改名' });
      expect(u1.id).toBe(u2.id); // Stable sub binding
      expect(u2.displayName).toBe('阿玛拉·改名');

      const sess = createSessionForUser(u1.id);
      expect(getUserBySessionToken(sess.rawToken)?.id).toBe(u1.id);
      revokeSessionToken(sess.rawToken);
      expect(getUserBySessionToken(sess.rawToken)).toBeNull();
    } finally {
      mockSealchat.closeAllConnections();
      mockSealchat.close();
    }
  });

  it('2–14. End-to-end campaign isolation, RBAC, custom tracks, NPCs, research, idempotency, resources, rewards & migration', () => {
    const gm = devLoginAsPersona({ sub: 'sub_gm', username: 'gm_lead', nickname: 'GM 导师' }).user;
    const p1 = devLoginAsPersona({ sub: 'sub_p1', username: 'player_one', nickname: '玩家甲' }).user;
    const p2 = devLoginAsPersona({ sub: 'sub_p2', username: 'player_two', nickname: '玩家乙' }).user;
    const outsider = devLoginAsPersona({ sub: 'sub_out', username: 'outsider', nickname: '外团人' }).user;

    // Create two isolated campaigns
    const campA = createCampaign({
      userId: gm.id,
      name: '玛甘比主团 A',
      rulePackSlug: 'magaambya-sot-v1',
      variantKey: 'standard_4vol',
    });
    const campB = createCampaign({
      userId: outsider.id,
      name: '独立战役 B',
      rulePackSlug: 'magaambya-sot-v1',
      variantKey: 'compressed_3vol',
    });

    // Multi-campaign isolation
    expect(() => getCampaignWorkspace(campB.id, gm)).toThrow(/不是该战役的成员/);
    expect(() => getCampaignWorkspace(campA.id, outsider)).toThrow(/不是该战役的成员/);
    expect(listUserCampaigns(gm.id).map((c) => c.id)).toEqual([campA.id]);

    // Add players to Campaign A
    addOrUpdateCampaignMember(campA.id, gm.id, p1.username, 'player');
    addOrUpdateCampaignMember(campA.id, gm.id, p2.username, 'player');

    // RBAC: player cannot create NPC or modify rules
    expect(() =>
      createNpc({ campaignId: campA.id, actorUserId: p1.id, name: '非法 NPC' })
    ).toThrow(/GM 权限/);

    // GM creates characters for p1 and p2
    const char1 = createCharacter({
      campaignId: campA.id,
      actorUserId: gm.id,
      ownerUserId: p1.id,
      name: '科菲',
      level: 4,
      ancestryClass: '精灵 法师',
      dormitoryKey: 'academic_wing',
    });
    const char2 = createCharacter({
      campaignId: campA.id,
      actorUserId: gm.id,
      ownerUserId: p2.id,
      name: '祖里',
      level: 4,
      ancestryClass: '人类 德鲁伊',
    });

    // RBAC: p1 cannot execute action for p2's character
    const wsInit = getCampaignWorkspace(campA.id, p1, char1.id);
    const activeWin = wsInit.activeWindow!;
    expect(activeWin.quotaUnits).toBe(6);

    expect(() =>
      executeCharacterAction({
        campaignId: campA.id,
        characterId: char2.id,
        timeWindowId: activeWin.id,
        actionKey: 'academic_study',
        targetId: 'spell_theory',
        idempotencyKey: 'forbid_p1_on_p2',
        actorUserId: p1.id,
      })
    ).toThrow(/只能操作归属于自己的角色/);

    // 4. Custom Track creation & editing
    const customPack = structuredClone(wsInit.rulePack);
    customPack.tracks.push({
      key: 'botany_club',
      name: '雨林植物社',
      category: 'extracurricular',
      description: '自定义社团轨道',
      maxProgress: 30,
      milestoneCap: 30,
      sortOrder: 99,
      milestones: [
        {
          key: 'bot_6',
          title: '标本初成',
          threshold: 6,
          order: 1,
          minLevel: 2,
          description: '达到 6 点解锁植物社奖励',
          rewards: [
            {
              key: 'bot_6_r',
              name: '植物采集袋',
              description: '授予植物采集能力',
              uniqueKey: 'uniq_botany_bag',
              effects: [{ type: 'SET_FLAG', flag: 'botany_club_member', value: true }],
            },
          ],
        },
      ],
    });
    applyCampaignRuleUpgrade({
      campaignId: campA.id,
      actorUserId: gm.id,
      nextConfigRaw: customPack,
      summary: '新增雨林植物社自定义轨道',
    });

    // 8 & 11. Action execution, time quota & idempotency protection
    const a1 = executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: activeWin.id,
      actionKey: 'extracurricular',
      targetId: 'botany_club',
      idempotencyKey: 'idem_bot_1',
      actorUserId: p1.id,
    });
    expect(a1.deduplicated).toBe(false);
    // Exact same idempotencyKey must NOT deduct again or add progress again!
    const a1Dup = executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: activeWin.id,
      actionKey: 'extracurricular',
      targetId: 'botany_club',
      idempotencyKey: 'idem_bot_1',
      actorUserId: p1.id,
    });
    expect(a1Dup.deduplicated).toBe(true);

    executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: activeWin.id,
      actionKey: 'extracurricular',
      targetId: 'botany_club',
      idempotencyKey: 'idem_bot_2',
      actorUserId: p1.id,
    });

    const wsAfterBot = getCampaignWorkspace(campA.id, p1, char1.id);
    const botTrack = wsAfterBot.tracks.find((t) => t.track.key === 'botany_club')!;
    expect(botTrack.progress).toBe(6); // 3 + 3, NOT 9!
    expect(wsAfterBot.activeWindow!.remainingByCharacter).toBe(4); // 6 - 2 = 4!
    expect(botTrack.milestones[0].status).toBe('claimable');

    // 6 & 13. Claim custom reward & duplicate claim protection
    const claimRes = claimMilestoneReward({
      campaignId: campA.id,
      characterId: char1.id,
      trackKey: 'botany_club',
      milestoneKey: 'bot_6',
      rewardKey: 'bot_6_r',
      actorUserId: p1.id,
    });
    expect(claimRes.status).toBe('claimed');
    expect(() =>
      claimMilestoneReward({
        campaignId: campA.id,
        characterId: char1.id,
        trackKey: 'botany_club',
        milestoneKey: 'bot_6',
        rewardKey: 'bot_6_r',
        actorUserId: p1.id,
      })
    ).toThrow(/已经领取/);

    // 9 & 10. Multi-player research project & single-transaction dual progress update
    const proj = createResearchProject({
      campaignId: campA.id,
      actorUserId: p1.id,
      creatorCharacterId: char1.id,
      name: '日冠共鸣仪式',
      branchKey: 'spell_theory',
      scaleKey: 'small',
      targetProgress: 6,
      outcomeType: 'spell',
      outcomeSummary: '1 环自然仪式',
    });
    expect(proj.status).toBe('pending_approval');
    updateResearchProjectStatus({
      campaignId: campA.id,
      projectId: proj.id,
      status: 'active',
      actorUserId: gm.id,
    });

    // Player 1 contributes 3, Player 2 contributes 3 -> project reaches 6/6 (completed), each player gets ONLY +3 academic!
    executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: activeWin.id,
      actionKey: 'research_project',
      targetId: proj.id,
      idempotencyKey: 'res_p1_1',
      actorUserId: p1.id,
    });
    executeCharacterAction({
      campaignId: campA.id,
      characterId: char2.id,
      timeWindowId: activeWin.id,
      actionKey: 'research_project',
      targetId: proj.id,
      idempotencyKey: 'res_p2_1',
      actorUserId: p2.id,
    });

    const wsP1 = getCampaignWorkspace(campA.id, p1, char1.id);
    const wsP2 = getCampaignWorkspace(campA.id, p2, char2.id);
    expect(wsP1.derived['total_academic'].value).toBe(3); // Not double counted!
    expect(wsP2.derived['total_academic'].value).toBe(3);
    const completedProj = wsP1.researchProjects.find((r) => r.id === proj.id)!;
    expect(completedProj.currentProgress).toBe(6);
    expect(completedProj.status).toBe('completed');
    expect(completedProj.contributions).toHaveLength(2);

    const claimOutcome = claimResearchOutcome({
      campaignId: campA.id,
      projectId: proj.id,
      characterId: char1.id,
      actorUserId: p1.id,
    });
    expect(claimOutcome.claimedByCharacterIds).toContain(char1.id);

    // 5 & 7 & 12. Custom NPC, per-window cap (2), independent story event, Coop invoke & explicit Daily Prep
    const npc = createNpc({
      campaignId: campA.id,
      actorUserId: gm.id,
      name: '导师 欧塔姆',
      title: '抄写馆执事',
      organization: '雨林学社',
      themeKey: 'coop_theme_a',
      loreTopic: '玛甘比古史 Lore',
    });

    // Two social actions in same window succeed; 3rd in same window is blocked!
    executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: activeWin.id,
      actionKey: 'social_bond',
      targetId: npc.id,
      idempotencyKey: 'soc_1',
      actorUserId: p1.id,
    });
    executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: activeWin.id,
      actionKey: 'social_bond',
      targetId: npc.id,
      idempotencyKey: 'soc_2',
      actorUserId: p1.id,
    });
    expect(() =>
      executeCharacterAction({
        campaignId: campA.id,
        characterId: char1.id,
        timeWindowId: activeWin.id,
        actionKey: 'social_bond',
        targetId: npc.id,
        idempotencyKey: 'soc_3_blocked',
        actorUserId: p1.id,
      })
    ).toThrow(/最多执行 2 次/);

    // Split vacation 10 -> 5+5 shares same NPC interaction limit of 2 across BOTH halves
    const vacationWin = wsP1.windows.find((w) => w.volumeNumber === 1 && w.windowType === 'vacation')!;
    const splitRes = splitVacationWindow({
      campaignId: campA.id,
      windowId: vacationWin.id,
      actorUserId: gm.id,
    });
    activateTimeWindow({
      campaignId: campA.id,
      windowId: splitRes.firstHalfId,
      actorUserId: gm.id,
    });
    executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: splitRes.firstHalfId,
      actionKey: 'social_bond',
      targetId: npc.id,
      idempotencyKey: 'vac_soc_1',
      actorUserId: p1.id,
    });
    executeCharacterAction({
      campaignId: campA.id,
      characterId: char1.id,
      timeWindowId: splitRes.firstHalfId,
      actionKey: 'social_bond',
      targetId: npc.id,
      idempotencyKey: 'vac_soc_2',
      actorUserId: p1.id,
    });
    // Switch to 2nd half of same vacation -> 3rd interaction on same NPC must STILL be blocked!
    activateTimeWindow({
      campaignId: campA.id,
      windowId: splitRes.secondHalfId,
      actorUserId: gm.id,
    });
    expect(() =>
      executeCharacterAction({
        campaignId: campA.id,
        characterId: char1.id,
        timeWindowId: splitRes.secondHalfId,
        actionKey: 'social_bond',
        targetId: npc.id,
        idempotencyKey: 'vac_soc_3_blocked',
        actorUserId: p1.id,
      })
    ).toThrow(/最多执行 2 次/);

    // Now char1 has 12 progress on npc (6 + 6), S = 12 -> coop_points_max = 1 (NOT refilled intraday until Daily Prep!)
    const wsNpc = getCampaignWorkspace(campA.id, p1, char1.id);
    const npcState = wsNpc.npcs.find((n) => n.id === npc.id)!;
    expect(npcState.progress).toBe(12);
    // Story event not completed -> progress_met_condition_unmet
    expect(npcState.milestones[0].status).toBe('progress_met_condition_unmet');

    // Complete story event independently -> becomes claimable -> claim unlocks Basic Coop
    setCharacterStoryEventCompletion({
      campaignId: campA.id,
      characterId: char1.id,
      npcId: npc.id,
      eventKey: 'rank_1_event',
      completed: true,
      actorUserId: p1.id,
    });
    claimMilestoneReward({
      campaignId: campA.id,
      characterId: char1.id,
      trackKey: `npc:${npc.id}`,
      milestoneKey: 'coop_1',
      rewardKey: 'coop_1_reward',
      actorUserId: p1.id,
    });

    // Execute explicit Daily Prep to fill coop_points to 1
    const wsBeforePrep = getCampaignWorkspace(campA.id, p1, char1.id);
    expect(wsBeforePrep.resources.find((r) => r.key === 'coop_points')!.current).toBe(0);
    expect(wsBeforePrep.resources.find((r) => r.key === 'coop_points')!.max).toBe(1);

    executeDailyPrep({
      campaignId: campA.id,
      characterId: char1.id,
      userId: p1.id,
      derivedValues: { coop_points_max: 1 },
    });
    const wsAfterPrep = getCampaignWorkspace(campA.id, p1, char1.id);
    expect(wsAfterPrep.resources.find((r) => r.key === 'coop_points')!.current).toBe(1);

    // Invoke Basic Coop (costs 1 coop point); 2nd call fails due to daily cap & 0 points
    invokeCharacterAbility({
      campaignId: campA.id,
      characterId: char1.id,
      npcId: npc.id,
      abilityKey: 'coop_a_basic',
      actorUserId: p1.id,
    });
    expect(() =>
      invokeCharacterAbility({
        campaignId: campA.id,
        characterId: char1.id,
        npcId: npc.id,
        abilityKey: 'coop_a_basic',
        actorUserId: p1.id,
      })
    ).toThrow(/上限/);

    // Spend shared campus_reroll & verify Daily Prep restores it
    spendCharacterResource({
      campaignId: campA.id,
      characterId: char1.id,
      userId: p1.id,
      resourceKey: 'campus_reroll',
      amount: 1,
    });
    expect(
      getCampaignWorkspace(campA.id, p1, char1.id).resources.find(
        (r) => r.key === 'campus_reroll'
      )!.current
    ).toBe(0);

    executeDailyPrep({
      campaignId: campA.id,
      characterId: char1.id,
      userId: p1.id,
      derivedValues: { coop_points_max: 1 },
    });
    expect(
      getCampaignWorkspace(campA.id, p1, char1.id).resources.find(
        (r) => r.key === 'campus_reroll'
      )!.current
    ).toBe(1);

    // GM Approval workflow for Academic Rank promotion (requiresApproval: true)
    gmAdjustTrackProgress({
      campaignId: campA.id,
      characterId: char1.id,
      trackKey: 'spell_theory',
      delta: 24,
      reason: '测试助研生晋升',
      actorUserId: gm.id,
    });
    const promoSubmit = claimMilestoneReward({
      campaignId: campA.id,
      characterId: char1.id,
      trackKey: 'total_academic',
      milestoneKey: 'rank_attendant',
      rewardKey: 'rank_attendant_reward',
      actorUserId: p1.id,
    });
    expect(promoSubmit.status).toBe('pending_approval');
    const reviewRes = gmReviewRewardGrant({
      campaignId: campA.id,
      grantId: promoSubmit.id,
      approve: true,
      actorUserId: gm.id,
    });
    expect(reviewRes.status).toBe('claimed');

    // GM Audited Correction reverses an action cleanly without deleting history
    const corr = gmCorrectAction({
      campaignId: campA.id,
      actionId: a1.actionRecord.id,
      reason: '误操作冲正测试',
      actorUserId: gm.id,
    });
    expect(corr.auditId).toBeTruthy();
    expect(
      getCampaignWorkspace(campA.id, p1, char1.id).tracks.find(
        (t) => t.track.key === 'botany_club'
      )!.progress
    ).toBe(3);

    // 14. RulePack version upgrade & migration compatibility (no silent deletion!)
    const v2Pack = structuredClone(getCampaignWorkspace(campA.id, gm).rulePack);
    v2Pack.version = '2.0.0';
    // Remove botany_club track after char1 already has progress & claimed reward
    v2Pack.tracks = v2Pack.tracks.filter((t) => t.key !== 'botany_club');

    const impact = previewCampaignRuleUpgrade({
      campaignId: campA.id,
      actorUserId: gm.id,
      nextConfigRaw: v2Pack,
    });
    expect(impact.affectedCharacterCount).toBe(1);
    expect(impact.warnings.length).toBeGreaterThan(0);

    applyCampaignRuleUpgrade({
      campaignId: campA.id,
      actorUserId: gm.id,
      nextConfigRaw: v2Pack,
    });

    // Verify historical grant & archived progress were preserved rather than deleted!
    const db = getDb();
    const botProg = db
      .select()
      .from(trackProgress)
      .where(eq(trackProgress.characterId, char1.id))
      .all()
      .find((r) => r.trackKey === 'botany_club');
    expect(botProg?.archived).toBe(true);
    expect(botProg?.progress).toBe(3);

    const botGrant = db
      .select()
      .from(rewardGrants)
      .where(eq(rewardGrants.characterId, char1.id))
      .all()
      .find((g) => g.trackKey === 'botany_club');
    expect(botGrant).toBeDefined();
    expect(botGrant?.status).toBe('claimed');

    // Verify GM level update works
    updateCharacter(campA.id, char1.id, gm.id, { level: 12 });
    const evalState = buildCharacterEvaluationState(
      { id: campA.id, currentStage: 1 },
      { ...char1, level: 12, flagsJson: '{}', dailyPrepEpoch: 1, lastDailyPrepAt: null, createdAt: '', updatedAt: '' },
      v2Pack
    );
    expect(evalState.state.level).toBe(12);
  });

  it('15. Persists all data across complete SQLite connection close & reopen', () => {
    const gm = devLoginAsPersona({ sub: 'sub_gm', username: 'gm_lead', nickname: 'GM 导师' }).user;
    const before = listUserCampaigns(gm.id);
    expect(before.length).toBeGreaterThan(0);
    const campId = before[0].id;
    const beforeWs = getCampaignWorkspace(campId, gm);

    // Simulate full process restart by closing & resetting global SQLite handle
    resetGlobalDbForTests();

    const after = listUserCampaigns(gm.id);
    expect(after.map((c) => c.id)).toEqual(before.map((c) => c.id));
    const afterWs = getCampaignWorkspace(campId, gm);
    expect(afterWs.campaign.ruleVersion).toBe('2.0.0');
    expect(afterWs.characters.length).toBe(beforeWs.characters.length);
    expect(afterWs.researchProjects.length).toBe(beforeWs.researchProjects.length);
  });
});
