import { and, desc, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import {
  campaignMembers,
  campaigns,
  characters,
  npcs,
  npcEvents,
  rulePacks,
  ruleVersions,
  timeWindows,
  users,
} from '@/db/schema';
import { seedBuiltInPresets } from '@/db/seed-preset';
import { validateRulePack, type RulePackConfig } from '@/engine';
import { generateId } from '@/lib/id';
import type { CampaignMemberDTO, CampaignSummaryDTO } from '@/lib/view-models';
import { writeAuditLog } from './audit.service';
import { AppError } from './errors';

export function requireCampaignMembership(
  campaignId: string,
  userId: string,
  db: AppDb = getDb()
): { campaign: typeof campaigns.$inferSelect; member: typeof campaignMembers.$inferSelect; rulePack: RulePackConfig } {
  const campaign = db
    .select()
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .get();
  if (!campaign) {
    throw new AppError(404, 'NOT_FOUND', '未找到指定战役');
  }

  const member = db
    .select()
    .from(campaignMembers)
    .where(
      and(
        eq(campaignMembers.campaignId, campaignId),
        eq(campaignMembers.userId, userId)
      )
    )
    .get();
  if (!member) {
    throw new AppError(403, 'FORBIDDEN', '你不是该战役的成员，无权访问此战役数据');
  }

  const rulePack = JSON.parse(campaign.activeRuleConfigJson) as RulePackConfig;
  return { campaign, member, rulePack };
}

export function requireCampaignGm(
  campaignId: string,
  userId: string,
  db: AppDb = getDb()
) {
  const ctx = requireCampaignMembership(campaignId, userId, db);
  if (ctx.member.role !== 'gm') {
    throw new AppError(403, 'FORBIDDEN', '此操作需要战役 GM 权限');
  }
  return ctx;
}

export function listUserCampaigns(userId: string): CampaignSummaryDTO[] {
  const db = getDb();
  const rows = db
    .select({
      campaign: campaigns,
      role: campaignMembers.role,
    })
    .from(campaignMembers)
    .innerJoin(campaigns, eq(campaignMembers.campaignId, campaigns.id))
    .where(eq(campaignMembers.userId, userId))
    .orderBy(desc(campaigns.updatedAt))
    .all();

  return rows.map(({ campaign, role }) => {
    const memberCount = db
      .select()
      .from(campaignMembers)
      .where(eq(campaignMembers.campaignId, campaign.id))
      .all().length;
    const characterCount = db
      .select()
      .from(characters)
      .where(eq(characters.campaignId, campaign.id))
      .all().length;

    return {
      id: campaign.id,
      name: campaign.name,
      description: campaign.description,
      status: campaign.status as 'active' | 'archived',
      variantKey: campaign.variantKey,
      currentStage: campaign.currentStage,
      rulePackId: campaign.rulePackId,
      ruleVersion: campaign.ruleVersion,
      role: role as 'gm' | 'player',
      memberCount,
      characterCount,
      updatedAt: campaign.updatedAt,
    };
  });
}

export function getCampaignMembers(campaignId: string): CampaignMemberDTO[] {
  const db = getDb();
  return db
    .select({
      id: campaignMembers.id,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      role: campaignMembers.role,
      joinedAt: campaignMembers.joinedAt,
    })
    .from(campaignMembers)
    .innerJoin(users, eq(campaignMembers.userId, users.id))
    .where(eq(campaignMembers.campaignId, campaignId))
    .all()
    .map((m) => ({
      ...m,
      role: m.role as 'gm' | 'player',
    }));
}

function buildInitialWindows(
  campaignId: string,
  pack: RulePackConfig,
  variantKey: string,
  now: string
) {
  const variant =
    pack.variants.find((v) => v.key === variantKey) || pack.variants[0];
  const rows: Array<typeof timeWindows.$inferInsert> = [];
  let seq = 1;

  for (let vol = 1; vol <= variant.volumes; vol++) {
    for (let w = 1; w <= variant.termWindowsPerVolume; w++) {
      const startWeek = (w - 1) * 2 + 1;
      const endWeek = w * 2;
      rows.push({
        id: generateId('tw'),
        campaignId,
        volumeNumber: vol,
        sequenceOrder: seq,
        windowType: 'term',
        limitGroupKey: `vol_${vol}_term_${w}`,
        name: `第 ${startWeek}–${endWeek} 周`,
        quotaUnits: variant.unitsPerTermWindow,
        status: seq === 1 ? 'active' : 'upcoming',
        createdAt: now,
      });
      seq++;
    }
    if (variant.vacationUnitsPerVolume > 0) {
      rows.push({
        id: generateId('tw'),
        campaignId,
        volumeNumber: vol,
        sequenceOrder: seq,
        windowType: 'vacation',
        limitGroupKey: `vol_${vol}_vacation`,
        name: `第 ${vol} 卷假期`,
        quotaUnits: variant.vacationUnitsPerVolume,
        status: 'upcoming',
        createdAt: now,
      });
      seq++;
    }
  }
  return rows;
}

export function createCampaign(params: {
  userId: string;
  name: string;
  description?: string;
  rulePackSlug?: string;
  variantKey?: string;
  customRulePack?: RulePackConfig;
}): CampaignSummaryDTO {
  seedBuiltInPresets();
  const db = getDb();
  const now = new Date().toISOString();

  let packConfig: RulePackConfig;
  if (params.customRulePack) {
    const check = validateRulePack(params.customRulePack);
    if (!check.valid || !check.data) {
      throw new AppError(400, 'VALIDATION_ERROR', `规则包校验失败：${check.errors.join('; ')}`);
    }
    packConfig = structuredClone(check.data);
  } else {
    const slug = params.rulePackSlug || 'magaambya-sot-v1';
    const rp = db.select().from(rulePacks).where(eq(rulePacks.slug, slug)).get();
    if (!rp) {
      throw new AppError(404, 'NOT_FOUND', `未找到规则预设：${slug}`);
    }
    const ver = db
      .select()
      .from(ruleVersions)
      .where(eq(ruleVersions.rulePackId, rp.id))
      .orderBy(desc(ruleVersions.createdAt))
      .get();
    if (!ver) {
      throw new AppError(404, 'NOT_FOUND', `规则预设 ${slug} 缺少版本数据`);
    }
    packConfig = JSON.parse(ver.configJson) as RulePackConfig;
  }

  const variantKey = params.variantKey || packConfig.defaultVariantKey;
  const variant =
    packConfig.variants.find((v) => v.key === variantKey) || packConfig.variants[0];

  // Apply variant's progressPerAction to campaign-owned editable rule copy
  packConfig = {
    ...packConfig,
    defaultVariantKey: variant.key,
    variables: {
      ...packConfig.variables,
      progressPerAction: variant.progressPerAction,
    },
  };

  const campaignId = generateId('cmp');
  db.transaction((tx) => {
    tx.insert(campaigns)
      .values({
        id: campaignId,
        name: params.name.trim(),
        description: (params.description || '').trim(),
        status: 'active',
        variantKey: variant.key,
        currentStage: 1,
        rulePackId: packConfig.id,
        ruleVersion: packConfig.version,
        activeRuleConfigJson: JSON.stringify(packConfig),
        createdByUserId: params.userId,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    tx.insert(campaignMembers)
      .values({
        id: generateId('mem'),
        campaignId,
        userId: params.userId,
        role: 'gm',
        joinedAt: now,
      })
      .run();

    const winRows = buildInitialWindows(campaignId, packConfig, variant.key, now);
    for (const w of winRows) {
      tx.insert(timeWindows).values(w).run();
    }

    writeAuditLog(
      {
        campaignId,
        actorUserId: params.userId,
        action: 'CAMPAIGN_CREATED',
        entityType: 'campaign',
        entityId: campaignId,
        summary: `创建战役「${params.name.trim()}」（预设 ${packConfig.id}@${packConfig.version} · ${variant.name}）`,
        payload: { variantKey: variant.key, rulePackId: packConfig.id },
      },
      tx as unknown as AppDb
    );
  });

  return {
    id: campaignId,
    name: params.name.trim(),
    description: (params.description || '').trim(),
    status: 'active',
    variantKey: variant.key,
    currentStage: 1,
    rulePackId: packConfig.id,
    ruleVersion: packConfig.version,
    role: 'gm',
    memberCount: 1,
    characterCount: 0,
    updatedAt: now,
  };
}

export function updateCampaign(
  campaignId: string,
  userId: string,
  patch: { name?: string; description?: string; status?: 'active' | 'archived'; currentStage?: number }
) {
  const db = getDb();
  const { campaign } = requireCampaignGm(campaignId, userId, db);
  const now = new Date().toISOString();

  db.transaction((tx) => {
    tx.update(campaigns)
      .set({
        name: patch.name !== undefined ? patch.name.trim() : campaign.name,
        description:
          patch.description !== undefined ? patch.description.trim() : campaign.description,
        status: patch.status ?? campaign.status,
        currentStage: patch.currentStage ?? campaign.currentStage,
        updatedAt: now,
      })
      .where(eq(campaigns.id, campaignId))
      .run();

    writeAuditLog(
      {
        campaignId,
        actorUserId: userId,
        action: 'CAMPAIGN_UPDATED',
        entityType: 'campaign',
        entityId: campaignId,
        summary: `更新战役设置`,
        payload: patch as Record<string, unknown>,
      },
      tx as unknown as AppDb
    );
  });
}

export function cloneCampaign(campaignId: string, userId: string, newName?: string): CampaignSummaryDTO {
  const db = getDb();
  const { campaign, rulePack } = requireCampaignGm(campaignId, userId, db);
  const now = new Date().toISOString();
  const clonedId = generateId('cmp');
  const title = (newName || `${campaign.name}（副本）`).trim();

  db.transaction((tx) => {
    tx.insert(campaigns)
      .values({
        id: clonedId,
        name: title,
        description: campaign.description,
        status: 'active',
        variantKey: campaign.variantKey,
        currentStage: 1,
        rulePackId: campaign.rulePackId,
        ruleVersion: campaign.ruleVersion,
        activeRuleConfigJson: campaign.activeRuleConfigJson,
        createdByUserId: userId,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    tx.insert(campaignMembers)
      .values({
        id: generateId('mem'),
        campaignId: clonedId,
        userId,
        role: 'gm',
        joinedAt: now,
      })
      .run();

    // Clone NPC templates/definitions without copying player character progress
    const srcNpcs = tx.select().from(npcs).where(eq(npcs.campaignId, campaignId)).all();
    for (const n of srcNpcs) {
      const newNpcId = generateId('npc');
      tx.insert(npcs)
        .values({
          ...n,
          id: newNpcId,
          campaignId: clonedId,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      const srcEvents = tx.select().from(npcEvents).where(eq(npcEvents.npcId, n.id)).all();
      for (const ev of srcEvents) {
        tx.insert(npcEvents)
          .values({
            ...ev,
            id: generateId('nev'),
            campaignId: clonedId,
            npcId: newNpcId,
          })
          .run();
      }
    }

    const winRows = buildInitialWindows(clonedId, rulePack, campaign.variantKey, now);
    for (const w of winRows) {
      tx.insert(timeWindows).values(w).run();
    }

    writeAuditLog(
      {
        campaignId: clonedId,
        actorUserId: userId,
        action: 'CAMPAIGN_CLONED',
        entityType: 'campaign',
        entityId: clonedId,
        summary: `从战役「${campaign.name}」复制创建`,
        payload: { sourceCampaignId: campaignId },
      },
      tx as unknown as AppDb
    );
  });

  return {
    id: clonedId,
    name: title,
    description: campaign.description,
    status: 'active',
    variantKey: campaign.variantKey,
    currentStage: 1,
    rulePackId: campaign.rulePackId,
    ruleVersion: campaign.ruleVersion,
    role: 'gm',
    memberCount: 1,
    characterCount: 0,
    updatedAt: now,
  };
}

export function deleteCampaign(campaignId: string, userId: string) {
  const db = getDb();
  requireCampaignGm(campaignId, userId, db);
  db.delete(campaigns).where(eq(campaigns.id, campaignId)).run();
}

export function addOrUpdateCampaignMember(
  campaignId: string,
  actorUserId: string,
  targetUsernameOrId: string,
  role: 'gm' | 'player'
) {
  const db = getDb();
  requireCampaignGm(campaignId, actorUserId, db);
  const target =
    db.select().from(users).where(eq(users.username, targetUsernameOrId)).get() ||
    db.select().from(users).where(eq(users.id, targetUsernameOrId)).get();

  if (!target) {
    throw new AppError(404, 'NOT_FOUND', `未找到用户：${targetUsernameOrId}（需先通过 SealChat 登录本站一次）`);
  }

  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(campaignMembers)
    .where(
      and(
        eq(campaignMembers.campaignId, campaignId),
        eq(campaignMembers.userId, target.id)
      )
    )
    .get();

  db.transaction((tx) => {
    if (existing) {
      tx.update(campaignMembers)
        .set({ role })
        .where(eq(campaignMembers.id, existing.id))
        .run();
    } else {
      tx.insert(campaignMembers)
        .values({
          id: generateId('mem'),
          campaignId,
          userId: target.id,
          role,
          joinedAt: now,
        })
        .run();
    }

    writeAuditLog(
      {
        campaignId,
        actorUserId,
        action: 'MEMBER_UPSERTED',
        entityType: 'member',
        entityId: target.id,
        summary: `设置成员 ${target.displayName} (@${target.username}) 角色为 ${role}`,
        payload: { role },
      },
      tx as unknown as AppDb
    );
  });
}
