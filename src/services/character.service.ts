import { and, asc, desc, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import {
  abilityUsageLogs,
  actionRecords,
  characterAbilities,
  characterEventCompletions,
  characters,
  npcEvents,
  npcs,
  researchContributions,
  researchProjects,
  resourcePools,
  rewardGrants,
  timeWindows,
  trackProgress,
  users,
} from '@/db/schema';
import {
  computeDerivedMetrics,
  evaluateMilestone,
  evaluateTrackMilestones,
  getEffectiveChapterCap,
  type CharacterEvaluationState,
  type EvaluatedMilestone,
  type RulePackConfig,
  type TrackDef,
} from '@/engine';
import { generateId } from '@/lib/id';
import type {
  AuthUserDTO,
  CampaignWorkspaceDTO,
  CharacterSummaryDTO,
  NpcWithStateDTO,
  ResearchProjectDTO,
  SlotOccupancyDTO,
  TimeWindowDTO,
} from '@/lib/view-models';
import { writeAuditLog } from './audit.service';
import {
  getCampaignMembers,
  requireCampaignGm,
  requireCampaignMembership,
} from './campaign.service';
import { AppError } from './errors';
import {
  ensureBaseResourcePoolsForCharacter,
  syncDynamicResourceCaps,
} from './resource.service';

export function requireCharacterAccess(
  campaignId: string,
  characterId: string,
  userId: string,
  requireWrite = false,
  db: AppDb = getDb()
) {
  const ctx = requireCampaignMembership(campaignId, userId, db);
  const char = db
    .select()
    .from(characters)
    .where(
      and(
        eq(characters.id, characterId),
        eq(characters.campaignId, campaignId)
      )
    )
    .get();
  if (!char) {
    throw new AppError(404, 'NOT_FOUND', '未找到指定角色');
  }
  if (requireWrite && ctx.member.role !== 'gm' && char.ownerUserId !== userId) {
    throw new AppError(403, 'FORBIDDEN', '你只能操作归属于自己的角色');
  }
  return { ...ctx, character: char };
}

export function createCharacter(params: {
  campaignId: string;
  actorUserId: string;
  name: string;
  level?: number;
  ancestryClass?: string;
  title?: string;
  dormitoryKey?: string | null;
  ownerUserId?: string | null;
  avatarUrl?: string | null;
  notes?: string;
}): CharacterSummaryDTO {
  const db = getDb();
  const { member, rulePack } = requireCampaignMembership(
    params.campaignId,
    params.actorUserId,
    db
  );
  // Players can create their own character; GMs can create for any member
  const ownerId =
    member.role === 'gm'
      ? (params.ownerUserId ?? params.actorUserId)
      : params.actorUserId;

  const now = new Date().toISOString();
  const charId = generateId('chr');

  db.transaction((tx) => {
    tx.insert(characters)
      .values({
        id: charId,
        campaignId: params.campaignId,
        ownerUserId: ownerId,
        name: params.name.trim(),
        title: (params.title || '').trim(),
        level: Math.max(1, params.level ?? 1),
        ancestryClass: (params.ancestryClass || '').trim(),
        dormitoryKey: params.dormitoryKey ?? null,
        avatarUrl: params.avatarUrl ?? null,
        notes: (params.notes || '').trim(),
        flagsJson: '{}',
        dailyPrepEpoch: 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    ensureBaseResourcePoolsForCharacter(
      params.campaignId,
      charId,
      rulePack,
      tx as unknown as AppDb
    );

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'CHARACTER_CREATED',
        entityType: 'character',
        entityId: charId,
        summary: `创建角色「${params.name.trim()}」(Lv.${params.level ?? 1})`,
        payload: { ownerUserId: ownerId },
      },
      tx as unknown as AppDb
    );
  });

  const owner = ownerId
    ? db.select().from(users).where(eq(users.id, ownerId)).get()
    : null;

  return {
    id: charId,
    campaignId: params.campaignId,
    ownerUserId: ownerId,
    ownerName: owner?.displayName ?? null,
    name: params.name.trim(),
    title: (params.title || '').trim(),
    level: Math.max(1, params.level ?? 1),
    ancestryClass: (params.ancestryClass || '').trim(),
    dormitoryKey: params.dormitoryKey ?? null,
    avatarUrl: params.avatarUrl ?? null,
    notes: (params.notes || '').trim(),
  };
}

export function updateCharacter(
  campaignId: string,
  characterId: string,
  actorUserId: string,
  patch: {
    name?: string;
    title?: string;
    level?: number;
    ancestryClass?: string;
    dormitoryKey?: string | null;
    ownerUserId?: string | null;
    avatarUrl?: string | null;
    notes?: string;
  }
) {
  const db = getDb();
  const { member, character } = requireCharacterAccess(
    campaignId,
    characterId,
    actorUserId,
    true,
    db
  );
  if (
    (patch.ownerUserId !== undefined || patch.level !== undefined) &&
    member.role !== 'gm'
  ) {
    throw new AppError(403, 'FORBIDDEN', '仅 GM 可变更角色归属或角色等级');
  }

  const now = new Date().toISOString();
  db.transaction((tx) => {
    tx.update(characters)
      .set({
        name: patch.name !== undefined ? patch.name.trim() : character.name,
        title: patch.title !== undefined ? patch.title.trim() : character.title,
        level: patch.level !== undefined ? Math.max(1, patch.level) : character.level,
        ancestryClass:
          patch.ancestryClass !== undefined
            ? patch.ancestryClass.trim()
            : character.ancestryClass,
        dormitoryKey:
          patch.dormitoryKey !== undefined ? patch.dormitoryKey : character.dormitoryKey,
        ownerUserId:
          patch.ownerUserId !== undefined ? patch.ownerUserId : character.ownerUserId,
        avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : character.avatarUrl,
        notes: patch.notes !== undefined ? patch.notes : character.notes,
        updatedAt: now,
      })
      .where(eq(characters.id, characterId))
      .run();

    writeAuditLog(
      {
        campaignId,
        actorUserId,
        action: 'CHARACTER_UPDATED',
        entityType: 'character',
        entityId: characterId,
        summary: `更新角色「${patch.name ?? character.name}」资料`,
        payload: patch as Record<string, unknown>,
      },
      tx as unknown as AppDb
    );
  });
}

export function toggleDormBonusFlag(
  campaignId: string,
  characterId: string,
  actorUserId: string,
  windowId: string
) {
  const db = getDb();
  const { character } = requireCharacterAccess(
    campaignId,
    characterId,
    actorUserId,
    true,
    db
  );
  const flags = JSON.parse(character.flagsJson || '{}') as Record<
    string,
    boolean | string | number
  >;
  const key = `dorm_bonus_used:${windowId}`;
  flags[key] = !Boolean(flags[key]);
  db.update(characters)
    .set({ flagsJson: JSON.stringify(flags), updatedAt: new Date().toISOString() })
    .where(eq(characters.id, characterId))
    .run();
  return Boolean(flags[key]);
}

export function buildCharacterEvaluationState(
  campaign: { id: string; currentStage: number },
  character: typeof characters.$inferSelect,
  rulePack: RulePackConfig,
  db: AppDb = getDb()
): {
  state: CharacterEvaluationState;
  derived: ReturnType<typeof computeDerivedMetrics>;
} {
  const progressRows = db
    .select()
    .from(trackProgress)
    .where(eq(trackProgress.characterId, character.id))
    .all();
  const grantRows = db
    .select()
    .from(rewardGrants)
    .where(eq(rewardGrants.characterId, character.id))
    .all();
  const abilityRows = db
    .select()
    .from(characterAbilities)
    .where(eq(characterAbilities.characterId, character.id))
    .all();
  const poolRows = db
    .select()
    .from(resourcePools)
    .where(eq(resourcePools.characterId, character.id))
    .all();
  const eventRows = db
    .select()
    .from(characterEventCompletions)
    .where(eq(characterEventCompletions.characterId, character.id))
    .all();

  const trackProgressMap: Record<string, number> = {};
  const trackCategoriesByKey: Record<string, string> = {};
  for (const t of rulePack.tracks) {
    if (!t.isTemplate) {
      trackProgressMap[t.key] = 0;
      trackCategoriesByKey[t.key] = t.category;
    }
  }
  for (const row of progressRows) {
    if (!row.archived) {
      trackProgressMap[row.trackKey] = row.progress;
      trackCategoriesByKey[row.trackKey] = row.category;
    }
  }

  const claimedMilestones: Record<string, boolean> = {};
  const pendingApprovalMilestones: Record<string, boolean> = {};
  const revokedMilestones: Record<string, boolean> = {};
  const occupiedSlots: Record<string, { abilityName: string; grantId: string } | null> = {};
  for (const s of rulePack.slots) occupiedSlots[s.key] = null;

  for (const g of grantRows) {
    const composite = `${g.trackKey}:${g.milestoneKey}`;
    if (g.status === 'claimed' || g.status === 'equipped') {
      claimedMilestones[composite] = true;
      if (g.installedSlotKey) {
        occupiedSlots[g.installedSlotKey] = {
          abilityName: g.selectedOption || g.rewardName,
          grantId: composite,
        };
      }
    } else if (g.status === 'pending_approval') {
      pendingApprovalMilestones[composite] = true;
    } else if (g.status === 'revoked') {
      revokedMilestones[composite] = true;
    }
  }

  const resourcesMap: Record<string, { current: number; max: number }> = {};
  for (const p of poolRows) {
    resourcesMap[p.resourceKey] = { current: p.current, max: p.max };
  }

  const flags = JSON.parse(character.flagsJson || '{}') as Record<
    string,
    boolean | string | number
  >;

  const state: CharacterEvaluationState = {
    characterId: character.id,
    level: character.level,
    campaignStage: campaign.currentStage,
    variables: rulePack.variables,
    trackProgress: trackProgressMap,
    trackCategoriesByKey,
    claimedMilestones,
    pendingApprovalMilestones,
    revokedMilestones,
    ownedAbilities: new Set(abilityRows.filter((a) => a.active).map((a) => a.abilityKey)),
    resources: resourcesMap,
    flags,
    completedEvents: new Set(eventRows.map((e) => e.eventKey)),
    occupiedSlots,
  };

  const derived = computeDerivedMetrics(rulePack, state);
  state.derivedMetrics = derived.values;
  for (const fl of derived.unlockedFlags) {
    state.flags[fl] = true;
  }

  return { state, derived };
}

export function resolveNpcTrackDef(
  npcRow: typeof npcs.$inferSelect,
  rulePack: RulePackConfig
): TrackDef {
  if (npcRow.customTrackConfigJson) {
    return JSON.parse(npcRow.customTrackConfigJson) as TrackDef;
  }
  const tpl = rulePack.npcTemplates.find((t) => t.key === npcRow.themeKey);
  const trackTpl =
    rulePack.tracks.find((t) => t.key === (tpl?.trackTemplateKey || 'npc_coop_default')) ||
    rulePack.tracks.find((t) => t.category === 'social');

  if (trackTpl) {
    return {
      ...trackTpl,
      key: `npc:${npcRow.id}`,
      name: `${npcRow.name} 羁绊`,
      isTemplate: false,
    };
  }
  return {
    key: `npc:${npcRow.id}`,
    name: `${npcRow.name} 羁绊`,
    category: 'social',
    description: '',
    maxProgress: 60,
    milestoneCap: 60,
    sortOrder: 10,
    milestones: [],
  };
}

export function getCampaignWorkspace(
  campaignId: string,
  user: AuthUserDTO,
  requestedCharacterId?: string
): CampaignWorkspaceDTO {
  const db = getDb();
  const { campaign, member, rulePack } = requireCampaignMembership(
    campaignId,
    user.id,
    db
  );
  const members = getCampaignMembers(campaignId);

  const charRows = db
    .select({
      char: characters,
      ownerName: users.displayName,
    })
    .from(characters)
    .leftJoin(users, eq(characters.ownerUserId, users.id))
    .where(eq(characters.campaignId, campaignId))
    .orderBy(asc(characters.createdAt))
    .all();

  const characterList: CharacterSummaryDTO[] = charRows.map(({ char, ownerName }) => ({
    id: char.id,
    campaignId: char.campaignId,
    ownerUserId: char.ownerUserId,
    ownerName: ownerName ?? null,
    name: char.name,
    title: char.title,
    level: char.level,
    ancestryClass: char.ancestryClass,
    dormitoryKey: char.dormitoryKey,
    avatarUrl: char.avatarUrl,
    notes: char.notes,
  }));

  // Pick active character: requested (if valid), else user's own character, else first character
  let activeCharRow =
    (requestedCharacterId
      ? charRows.find((r) => r.char.id === requestedCharacterId)?.char
      : undefined) ||
    charRows.find((r) => r.char.ownerUserId === user.id)?.char ||
    charRows[0]?.char ||
    null;

  if (
    activeCharRow &&
    member.role !== 'gm' &&
    activeCharRow.ownerUserId !== user.id
  ) {
    // Players can view party characters or default to their own if they own one
    const own = charRows.find((r) => r.char.ownerUserId === user.id)?.char;
    if (own && !requestedCharacterId) activeCharRow = own;
  }

  // Time Windows
  const winRows = db
    .select()
    .from(timeWindows)
    .where(eq(timeWindows.campaignId, campaignId))
    .orderBy(asc(timeWindows.sequenceOrder))
    .all();

  const allActions = db
    .select({
      act: actionRecords,
      charName: characters.name,
      winName: timeWindows.name,
      winVol: timeWindows.volumeNumber,
      winType: timeWindows.windowType,
      winLimitGroup: timeWindows.limitGroupKey,
    })
    .from(actionRecords)
    .innerJoin(characters, eq(actionRecords.characterId, characters.id))
    .innerJoin(timeWindows, eq(actionRecords.timeWindowId, timeWindows.id))
    .where(eq(actionRecords.campaignId, campaignId))
    .orderBy(desc(actionRecords.createdAt))
    .all();

  const academicTrackKeys = new Set(
    rulePack.tracks.filter((t) => t.category === 'academic').map((t) => t.key)
  );

  const windowsDTO: TimeWindowDTO[] = winRows.map((w) => {
    const spent = activeCharRow
      ? allActions
          .filter(
            (a) =>
              a.act.characterId === activeCharRow!.id &&
              a.act.timeWindowId === w.id &&
              !a.act.correctedByAuditId
          )
          .reduce((sum, a) => sum + a.act.timeCost, 0)
      : 0;

    // Academic gain in this volume's TERM windows (per rule: vacation does not retroactively alter term eval)
    const academicGainInVolume = activeCharRow
      ? allActions
          .filter(
            (a) =>
              a.act.characterId === activeCharRow!.id &&
              a.winVol === w.volumeNumber &&
              a.winType === 'term' &&
              !a.act.correctedByAuditId &&
              (a.act.actionKey === 'academic_study' ||
                a.act.actionKey === 'research_project' ||
                (a.act.targetId && academicTrackKeys.has(a.act.targetId)))
          )
          .reduce((sum, a) => sum + a.act.progressDelta, 0)
      : 0;

    return {
      id: w.id,
      campaignId: w.campaignId,
      volumeNumber: w.volumeNumber,
      sequenceOrder: w.sequenceOrder,
      windowType: w.windowType as 'term' | 'vacation' | 'custom',
      limitGroupKey: w.limitGroupKey,
      name: w.name,
      quotaUnits: w.quotaUnits,
      status: w.status as 'upcoming' | 'active' | 'closed',
      spentByCharacter: spent,
      remainingByCharacter: Math.max(0, w.quotaUnits - spent),
      academicGainInVolume,
    };
  });

  const activeWindow = windowsDTO.find((w) => w.status === 'active') || null;

  // Evaluate active character state
  let derived: CampaignWorkspaceDTO['derived'] = {};
  const derivedMilestones: Record<string, EvaluatedMilestone[]> = {};
  let tracksDTO: CampaignWorkspaceDTO['tracks'] = [];
  let npcsDTO: NpcWithStateDTO[] = [];
  let resourcesDTO: CampaignWorkspaceDTO['resources'] = [];
  let slotsDTO: SlotOccupancyDTO[] = [];
  let ownedAbilitiesDTO: CampaignWorkspaceDTO['ownedAbilities'] = [];
  let grantsDTO: CampaignWorkspaceDTO['grants'] = [];
  let dormBonusUsedInWindow = false;

  const npcRows = db
    .select()
    .from(npcs)
    .where(eq(npcs.campaignId, campaignId))
    .orderBy(asc(npcs.createdAt))
    .all();

  if (activeCharRow) {
    const evalBundle = buildCharacterEvaluationState(
      campaign,
      activeCharRow,
      rulePack,
      db
    );
    const { state } = evalBundle;
    derived = evalBundle.derived.details;

    syncDynamicResourceCaps(
      campaignId,
      activeCharRow.id,
      rulePack,
      evalBundle.derived.values,
      db
    );

    // Derived metric milestones (e.g. Academic Ranks)
    for (const metric of rulePack.derivedMetrics) {
      if (metric.milestones && metric.milestones.length > 0) {
        const val = evalBundle.derived.values[metric.key] ?? 0;
        derivedMilestones[metric.key] = [...metric.milestones]
          .sort((a, b) => a.order - b.order)
          .map((m) => evaluateMilestone(metric.key, m, val, state));
      }
    }

    // Non-template tracks
    tracksDTO = rulePack.tracks
      .filter((t) => !t.isTemplate && t.category !== 'social')
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((track) => {
        const progress = state.trackProgress[track.key] ?? 0;
        return {
          track,
          progress,
          effectiveCap: getEffectiveChapterCap(track, campaign.currentStage),
          milestones: evaluateTrackMilestones(track, progress, state),
        };
      });

    // Daily ability usage in current dailyPrepEpoch
    const epochUsage = db
      .select()
      .from(abilityUsageLogs)
      .where(
        and(
          eq(abilityUsageLogs.characterId, activeCharRow.id),
          eq(abilityUsageLogs.dailyPrepEpoch, activeCharRow.dailyPrepEpoch)
        )
      )
      .all();

    // Enhancement level from social network S
    const enhLevel: 0 | 1 | 2 = state.flags['coop_enhance_2']
      ? 2
      : state.flags['coop_enhance_1']
        ? 1
        : 0;

    // NPCs with individual relationship progress
    npcsDTO = npcRows.map((npcRow) => {
      const trackDef = resolveNpcTrackDef(npcRow, rulePack);
      const trackKey = `npc:${npcRow.id}`;
      const progress = state.trackProgress[trackKey] ?? 0;
      const evRows = db
        .select()
        .from(npcEvents)
        .where(eq(npcEvents.npcId, npcRow.id))
        .orderBy(asc(npcEvents.sortOrder))
        .all();

      const evaluatedMs = evaluateTrackMilestones(trackDef, progress, state, {
        npcId: npcRow.id,
        trackKeyOverride: trackKey,
      });

      // Count interactions in active window's limitGroupKey (handles split 5+5 vacation sharing max 2 cap!)
      const windowInteractionsUsed = activeWindow
        ? allActions.filter(
            (a) =>
              a.act.characterId === activeCharRow!.id &&
              a.act.actionKey === 'social_bond' &&
              a.act.targetId === npcRow.id &&
              a.winLimitGroup === activeWindow.limitGroupKey &&
              !a.act.correctedByAuditId
          ).length
        : 0;

      const npcUsageToday = epochUsage.filter((u) => u.npcId === npcRow.id);
      const hasTacitCoop = Boolean(state.claimedMilestones[`${trackKey}:coop_4`]);
      const dailyCoopCallsMax = hasTacitCoop ? 2 : 1;

      const tpl = rulePack.npcTemplates.find((t) => t.key === npcRow.themeKey);
      const abilityKeys = tpl
        ? [tpl.basicAbilityKey, tpl.advancedAbilityKey, tpl.signatureAbilityKey]
        : [];

      const npcAbilities = abilityKeys
        .map((ak) => rulePack.abilities.find((a) => a.key === ak))
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((ab) => {
          let unlocked = false;
          let unlockHint = '';
          if (ab.tier === 'basic') {
            unlocked = Boolean(state.claimedMilestones[`${trackKey}:coop_1`]);
            unlockHint = '需解锁 I：熟识（12 点）';
          } else if (ab.tier === 'advanced') {
            unlocked = Boolean(state.claimedMilestones[`${trackKey}:coop_3`]);
            unlockHint = '需解锁 III：信任（36 点）';
          } else if (ab.tier === 'signature') {
            const hasRank5 = Boolean(state.claimedMilestones[`${trackKey}:coop_5`]);
            unlocked = hasRank5 && state.level >= 12;
            unlockHint = !hasRank5 ? '需解锁 V：羁绊（60 点）' : '需角色达到 12 级';
          }
          const baseCost = ab.resourceCosts?.[0]?.amount ?? 1;
          const enhCost = ab.enhancedResourceCosts?.[0]?.amount ?? 2;
          return {
            key: ab.key,
            name: ab.name,
            tier: ab.tier || 'basic',
            actionCost: ab.actionCost || '',
            description: ab.description,
            enhancedTier1Desc: ab.enhancedTier1Desc,
            enhancedTier2Desc: ab.enhancedTier2Desc,
            unlocked,
            unlockHint,
            coopCost: baseCost,
            enhancedCost: enhCost,
            enhancementLevel: ab.tier === 'basic' ? enhLevel : 0,
          };
        });

      const dailySignatureUsed = npcUsageToday.some((u) => {
        const ab = rulePack.abilities.find((a) => a.key === u.abilityKey);
        return ab?.isSignaturePerNpc;
      });

      return {
        id: npcRow.id,
        campaignId: npcRow.campaignId,
        name: npcRow.name,
        title: npcRow.title,
        organization: npcRow.organization,
        tags: JSON.parse(npcRow.tagsJson || '[]'),
        themeKey: npcRow.themeKey,
        loreTopic: npcRow.loreTopic,
        avatarUrl: npcRow.avatarUrl,
        portraitUrl: npcRow.portraitUrl,
        bio: npcRow.bio,
        visible: npcRow.visible,
        contactable: npcRow.contactable,
        contactNote: npcRow.contactNote,
        customFields: JSON.parse(npcRow.customFieldsJson || '{}'),
        track: trackDef,
        progress,
        effectiveCap: getEffectiveChapterCap(trackDef, campaign.currentStage),
        windowInteractionsUsed,
        giftUsedThisVolume: Boolean(
          state.flags[`gift_used:${npcRow.id}:vol_${campaign.currentStage}`]
        ),
        dailyCoopCallsUsed: npcUsageToday.length,
        dailyCoopCallsMax,
        dailySignatureUsed,
        milestones: evaluatedMs,
        events: evRows.map((ev) => ({
          id: ev.id,
          eventKey: ev.eventKey,
          title: ev.title,
          description: ev.description,
          milestoneThreshold: ev.milestoneThreshold,
          completedForCharacter: state.completedEvents.has(
            `npc:${npcRow.id}:${ev.eventKey}`
          ),
        })),
        abilities: npcAbilities,
      };
    });

    // Resource pools
    const pools = db
      .select()
      .from(resourcePools)
      .where(eq(resourcePools.characterId, activeCharRow.id))
      .all();
    resourcesDTO = pools.map((p) => {
      const def = rulePack.resources.find((r) => r.key === p.resourceKey);
      return {
        key: p.resourceKey,
        name: p.name,
        description: def?.description || '',
        current: p.current,
        max: p.max,
        recoveryTrigger: p.recoveryTrigger,
        sharedGroup: p.sharedGroup ?? undefined,
      };
    });

    // Slots occupancy
    const grantRows = db
      .select()
      .from(rewardGrants)
      .where(eq(rewardGrants.characterId, activeCharRow.id))
      .orderBy(desc(rewardGrants.createdAt))
      .all();

    grantsDTO = grantRows.map((g) => ({
      id: g.id,
      characterId: g.characterId,
      trackKey: g.trackKey,
      milestoneKey: g.milestoneKey,
      rewardKey: g.rewardKey,
      rewardName: g.rewardName,
      status: g.status,
      selectedOption: g.selectedOption,
      installedSlotKey: g.installedSlotKey,
      legacyRuleVersion: g.legacyRuleVersion,
      notes: g.notes,
      createdAt: g.createdAt,
    }));

    slotsDTO = rulePack.slots.map((s) => {
      const occupying = grantRows.find(
        (g) =>
          g.installedSlotKey === s.key &&
          (g.status === 'claimed' || g.status === 'equipped')
      );
      return {
        slotKey: s.key,
        name: s.name,
        slotType: s.slotType,
        tier: s.tier,
        minLevel: s.minLevel,
        maxFeatLevel: s.maxFeatLevel,
        description: s.description,
        installedLabel: occupying
          ? occupying.selectedOption || occupying.rewardName
          : null,
        grantId: occupying?.id ?? null,
        sourceTrackKey: occupying?.trackKey ?? null,
        notes: occupying?.notes ?? null,
      };
    });

    ownedAbilitiesDTO = [...state.ownedAbilities]
      .map((ak) => rulePack.abilities.find((a) => a.key === ak))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((ab) => ({
        key: ab.key,
        name: ab.name,
        category: ab.category,
        actionCost: ab.actionCost || '',
        description: ab.description,
        resourceKey: ab.resourceCosts?.[0]?.resourceKey,
        resourceCost: ab.resourceCosts?.[0]?.amount,
      }));

    if (activeWindow) {
      dormBonusUsedInWindow = Boolean(
        state.flags[`dorm_bonus_used:${activeWindow.id}`]
      );
    }
  } else {
    // Still show tracks & NPCs structure even before first character exists
    tracksDTO = rulePack.tracks
      .filter((t) => !t.isTemplate && t.category !== 'social')
      .map((track) => ({
        track,
        progress: 0,
        effectiveCap: getEffectiveChapterCap(track, campaign.currentStage),
        milestones: [],
      }));
  }

  // Pending approvals across entire campaign for GM
  const pendingApprovalRows = db
    .select()
    .from(rewardGrants)
    .where(
      and(
        eq(rewardGrants.campaignId, campaignId),
        eq(rewardGrants.status, 'pending_approval')
      )
    )
    .orderBy(desc(rewardGrants.createdAt))
    .all();

  // Research Projects
  const projRows = db
    .select()
    .from(researchProjects)
    .where(eq(researchProjects.campaignId, campaignId))
    .orderBy(desc(researchProjects.createdAt))
    .all();

  const contribRows = db
    .select({
      c: researchContributions,
      charName: characters.name,
    })
    .from(researchContributions)
    .innerJoin(characters, eq(researchContributions.characterId, characters.id))
    .where(eq(researchContributions.campaignId, campaignId))
    .orderBy(asc(researchContributions.createdAt))
    .all();

  const researchProjectsDTO: ResearchProjectDTO[] = projRows.map((p) => {
    const branch = rulePack.tracks.find((t) => t.key === p.branchKey);
    return {
      id: p.id,
      campaignId: p.campaignId,
      name: p.name,
      branchKey: p.branchKey,
      branchName: branch?.name || p.branchKey,
      scaleKey: p.scaleKey,
      targetProgress: p.targetProgress,
      currentProgress: p.currentProgress,
      status: p.status as ResearchProjectDTO['status'],
      outcomeType: p.outcomeType as ResearchProjectDTO['outcomeType'],
      outcomeSummary: p.outcomeSummary,
      specDetails: p.specDetails,
      creatorCharacterId: p.creatorCharacterId,
      claimedByCharacterIds: JSON.parse(p.claimedByJson || '[]'),
      contributions: contribRows
        .filter((r) => r.c.projectId === p.id)
        .map((r) => ({
          id: r.c.id,
          characterId: r.c.characterId,
          characterName: r.charName,
          amount: r.c.amount,
          windowLabel: r.c.windowLabel,
          note: r.c.note,
          createdAt: r.c.createdAt,
        })),
      createdAt: p.createdAt,
    };
  });

  return {
    user,
    campaign: {
      id: campaign.id,
      name: campaign.name,
      description: campaign.description,
      status: campaign.status as 'active' | 'archived',
      variantKey: campaign.variantKey,
      currentStage: campaign.currentStage,
      rulePackId: campaign.rulePackId,
      ruleVersion: campaign.ruleVersion,
      role: member.role as 'gm' | 'player',
      memberCount: members.length,
      characterCount: characterList.length,
      updatedAt: campaign.updatedAt,
    },
    rulePack,
    members,
    characters: characterList,
    activeCharacter: activeCharRow
      ? characterList.find((c) => c.id === activeCharRow!.id) || null
      : null,
    activeWindow,
    windows: windowsDTO,
    derived,
    derivedMilestones,
    tracks: tracksDTO,
    npcs: npcsDTO,
    resources: resourcesDTO,
    slots: slotsDTO,
    ownedAbilities: ownedAbilitiesDTO,
    grants: grantsDTO,
    pendingApprovals: pendingApprovalRows.map((g) => ({
      id: g.id,
      characterId: g.characterId,
      trackKey: g.trackKey,
      milestoneKey: g.milestoneKey,
      rewardKey: g.rewardKey,
      rewardName: g.rewardName,
      status: g.status,
      selectedOption: g.selectedOption,
      installedSlotKey: g.installedSlotKey,
      legacyRuleVersion: g.legacyRuleVersion,
      notes: g.notes,
      createdAt: g.createdAt,
    })),
    researchProjects: researchProjectsDTO,
    recentActions: allActions.slice(0, 60).map((r) => ({
      id: r.act.id,
      characterId: r.act.characterId,
      characterName: r.charName,
      timeWindowId: r.act.timeWindowId,
      windowName: r.winName,
      actionKey: r.act.actionKey,
      actionName: r.act.actionName,
      targetType: r.act.targetType,
      targetId: r.act.targetId,
      targetLabel: r.act.targetLabel,
      timeCost: r.act.timeCost,
      progressDelta: r.act.progressDelta,
      projectProgressDelta: r.act.projectProgressDelta,
      note: r.act.note,
      correctedByAuditId: r.act.correctedByAuditId,
      isCorrection: r.act.isCorrection,
      createdAt: r.act.createdAt,
    })),
    dormBonusUsedInWindow,
    lastDailyPrepAt: activeCharRow?.lastDailyPrepAt ?? null,
  };
}
