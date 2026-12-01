import { and, desc, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import {
  campaigns,
  rewardGrants,
  rulePacks,
  ruleVersions,
  trackProgress,
} from '@/db/schema';
import { seedBuiltInPresets } from '@/db/seed-preset';
import {
  analyzeMigrationImpact,
  validateRulePack,
  type MigrationImpactReport,
  type RulePackConfig,
} from '@/engine';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import { requireCampaignGm } from './campaign.service';
import { AppError } from './errors';

export function listAvailableRulePacks() {
  seedBuiltInPresets();
  const db = getDb();
  const packs = db.select().from(rulePacks).orderBy(desc(rulePacks.isBuiltIn)).all();
  return packs.map((p) => {
    const versions = db
      .select()
      .from(ruleVersions)
      .where(eq(ruleVersions.rulePackId, p.id))
      .orderBy(desc(ruleVersions.createdAt))
      .all();
    const latestConfig = versions[0]
      ? (JSON.parse(versions[0].configJson) as RulePackConfig)
      : null;
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description,
      systemTag: p.systemTag,
      isBuiltIn: p.isBuiltIn,
      latestVersion: versions[0]?.version || '1.0.0',
      variants: latestConfig?.variants ?? [],
    };
  });
}

export function importGlobalRulePack(params: {
  actorUserId: string;
  rawConfig: unknown;
  changelog?: string;
}) {
  const check = validateRulePack(params.rawConfig);
  if (!check.valid || !check.data) {
    throw new AppError(400, 'VALIDATION_ERROR', `规则包 Schema 校验失败：${check.errors.join('；')}`);
  }
  const config = check.data;
  const db = getDb();
  const now = new Date().toISOString();

  return db.transaction((tx) => {
    let pack = tx
      .select()
      .from(rulePacks)
      .where(eq(rulePacks.slug, config.id))
      .get();

    if (!pack) {
      const packId = generateId('rp');
      tx.insert(rulePacks)
        .values({
          id: packId,
          slug: config.id,
          name: config.name,
          description: config.description,
          systemTag: config.systemTag,
          isBuiltIn: false,
          createdByUserId: params.actorUserId,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      pack = tx.select().from(rulePacks).where(eq(rulePacks.id, packId)).get()!;
    }

    const existsVer = tx
      .select()
      .from(ruleVersions)
      .where(
        and(
          eq(ruleVersions.rulePackId, pack.id),
          eq(ruleVersions.version, config.version)
        )
      )
      .get();

    if (existsVer) {
      throw new AppError(409, 'CONFLICT', `规则包 ${config.id} 的版本 v${config.version} 已存在`);
    }

    const versionId = generateId('rv');
    tx.insert(ruleVersions)
      .values({
        id: versionId,
        rulePackId: pack.id,
        version: config.version,
        configJson: JSON.stringify(config),
        changelog: params.changelog || 'Imported rule pack version',
        createdAt: now,
      })
      .run();

    return { rulePackId: pack.id, slug: config.id, version: config.version };
  });
}

export function previewCampaignRuleUpgrade(params: {
  campaignId: string;
  actorUserId: string;
  nextConfigRaw: unknown;
}): MigrationImpactReport {
  const check = validateRulePack(params.nextConfigRaw);
  if (!check.valid || !check.data) {
    throw new AppError(400, 'VALIDATION_ERROR', `规则包校验失败：${check.errors.join('；')}`);
  }
  const db = getDb();
  const { rulePack: currentPack } = requireCampaignGm(
    params.campaignId,
    params.actorUserId,
    db
  );

  const existingGrants = db
    .select()
    .from(rewardGrants)
    .where(eq(rewardGrants.campaignId, params.campaignId))
    .all();

  const existingProgress = db
    .select()
    .from(trackProgress)
    .where(eq(trackProgress.campaignId, params.campaignId))
    .all();

  return analyzeMigrationImpact({
    fromPack: currentPack,
    toPack: check.data,
    existingGrants: existingGrants.map((g) => ({
      characterId: g.characterId,
      trackKey: g.trackKey,
      milestoneKey: g.milestoneKey,
      status: g.status,
    })),
    existingProgress: existingProgress.map((p) => ({
      characterId: p.characterId,
      trackKey: p.trackKey,
      progress: p.progress,
    })),
  });
}

/**
 * Safely saves or upgrades a campaign's editable rule configuration.
 * Never deletes historical grants or silently overwrites claimed rewards:
 * - Grants whose milestone was modified/removed are tagged with `legacyRuleVersion`.
 * - Progress on removed tracks is marked `archived = true` rather than deleted.
 */
export function applyCampaignRuleUpgrade(params: {
  campaignId: string;
  actorUserId: string;
  nextConfigRaw: unknown;
  summary?: string;
}) {
  const check = validateRulePack(params.nextConfigRaw);
  if (!check.valid || !check.data) {
    throw new AppError(400, 'VALIDATION_ERROR', `规则包校验失败：${check.errors.join('；')}`);
  }
  const nextPack = check.data;
  const db = getDb();
  const now = new Date().toISOString();

  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { campaign, rulePack: prevPack } = requireCampaignGm(
      params.campaignId,
      params.actorUserId,
      txDb
    );

    const existingGrants = tx
      .select()
      .from(rewardGrants)
      .where(eq(rewardGrants.campaignId, params.campaignId))
      .all();

    const existingProgress = tx
      .select()
      .from(trackProgress)
      .where(eq(trackProgress.campaignId, params.campaignId))
      .all();

    const report = analyzeMigrationImpact({
      fromPack: prevPack,
      toPack: nextPack,
      existingGrants: existingGrants.map((g) => ({
        characterId: g.characterId,
        trackKey: g.trackKey,
        milestoneKey: g.milestoneKey,
        status: g.status,
      })),
      existingProgress: existingProgress.map((p) => ({
        characterId: p.characterId,
        trackKey: p.trackKey,
        progress: p.progress,
      })),
    });

    // Archive progress on removed non-NPC tracks instead of deleting
    const nextTrackKeys = new Set(nextPack.tracks.map((t) => t.key));
    for (const p of existingProgress) {
      if (!p.trackKey.startsWith('npc:') && !nextTrackKeys.has(p.trackKey)) {
        tx.update(trackProgress)
          .set({ archived: true, updatedAt: now })
          .where(eq(trackProgress.id, p.id))
          .run();
      }
    }

    // Tag grants affected by milestone modification/removal with legacyRuleVersion
    const affectedMilestoneKeys = new Set(
      report.diffs
        .filter((d) => d.entityType === 'milestone' && d.changeType !== 'added')
        .map((d) => d.key)
    );
    for (const g of existingGrants) {
      const composite = `${g.trackKey}:${g.milestoneKey}`;
      if (affectedMilestoneKeys.has(composite) && !g.legacyRuleVersion) {
        tx.update(rewardGrants)
          .set({ legacyRuleVersion: prevPack.version, updatedAt: now })
          .where(eq(rewardGrants.id, g.id))
          .run();
      }
    }

    tx.update(campaigns)
      .set({
        rulePackId: nextPack.id,
        ruleVersion: nextPack.version,
        activeRuleConfigJson: JSON.stringify(nextPack),
        updatedAt: now,
      })
      .where(eq(campaigns.id, campaign.id))
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'CAMPAIGN_RULES_UPGRADED',
        entityType: 'campaign',
        entityId: campaign.id,
        summary:
          params.summary ||
          `更新战役规则配置 (${prevPack.version} → ${nextPack.version}，共 ${report.diffs.length} 项变更)`,
        payload: {
          fromVersion: prevPack.version,
          toVersion: nextPack.version,
          diffCount: report.diffs.length,
          warnings: report.warnings,
        },
      },
      txDb
    );

    return { report };
  });
}
