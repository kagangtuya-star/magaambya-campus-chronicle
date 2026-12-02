import { and, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import { abilityUsageLogs, characters, npcEvents, npcs, rewardGrants, trackProgress } from '@/db/schema';
import { NpcDefinitionSchema } from '@/engine/npc';
import { resolveNpcDefinition } from '@/lib/npc-presets';
import type { ConditionNode, NpcDefinition, RulePackConfig } from '@/engine/types';
import { UpdateNpcSchema, type NpcUpdatePreview } from '@/lib/npc-input';
import { generateId } from '@/lib/id';
import { requireCampaignGm } from './campaign.service';
import { writeAuditLog } from './audit.service';
import { AppError } from './errors';

export function validateNpcDefinition(definition: NpcDefinition, rulePack: RulePackConfig) {
  const result = NpcDefinitionSchema.safeParse(definition);
  if (!result.success) throw new AppError(400, 'VALIDATION_ERROR', result.error.issues.map((i) => i.message).join('；'));
  const resources = new Set(rulePack.resources.map((r) => r.key));
  const milestones = new Set(definition.track.milestones.map((m) => m.key));
  const checkCondition = (condition?: ConditionNode) => {
    if (!condition) return;
    if (condition.op === 'ALL' || condition.op === 'ANY') condition.conditions.forEach(checkCondition);
    else if (condition.op === 'NOT') checkCondition(condition.condition);
    else if (condition.op === 'MILESTONE_CLAIMED' &&
      (condition.trackKey === '$SELF' || condition.trackKey === definition.track.key) && !milestones.has(condition.milestoneKey)) {
      throw new AppError(400, 'VALIDATION_ERROR', `条件引用的节点不存在：${condition.milestoneKey}`);
    }
  };
  for (const ability of definition.coop.abilities) {
    for (const cost of [...ability.resourceCosts ?? [], ...ability.enhancedResourceCosts ?? []]) {
      if (!resources.has(cost.resourceKey)) throw new AppError(400, 'VALIDATION_ERROR', `能力「${ability.name}」引用的资源不存在：${cost.resourceKey}`);
    }
    [ability.condition, ability.enhancementCondition, ability.enhancedTier2Condition].forEach(checkCondition);
  }
  definition.track.milestones.forEach((m) => checkCondition(m.condition));
  return result.data;
}

export function syncNpcEvents(db: AppDb, campaignId: string, npcId: string, name: string, definition: NpcDefinition) {
  for (const milestone of definition.track.milestones) {
    if (!milestone.requiresStoryEventKey) continue;
    const values = {
      title: `${name} · ${milestone.title} 个人剧情`, description: milestone.description,
      milestoneThreshold: milestone.threshold, sortOrder: milestone.order,
    };
    db.insert(npcEvents).values({
      id: generateId('nev'), campaignId, npcId, eventKey: milestone.requiresStoryEventKey, ...values,
    }).onConflictDoUpdate({ target: [npcEvents.npcId, npcEvents.eventKey], set: values }).run();
  }
  // Removed event definitions stay archived in place; completion records keep their stable keys.
}

function prepareNpcUpdate(campaignId: string, npcId: string, actorUserId: string, raw: unknown, db: AppDb) {
  const { rulePack } = requireCampaignGm(campaignId, actorUserId, db);
  const parsed = UpdateNpcSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'NPC 参数无效', parsed.error.issues);
  const patch = parsed.data;
  const npc = db.select().from(npcs).where(and(eq(npcs.id, npcId), eq(npcs.campaignId, campaignId))).get();
  if (!npc) throw new AppError(404, 'NOT_FOUND', '未找到 NPC');
  if (patch.expectedRevision !== undefined && patch.expectedRevision !== npc.configRevision) {
    throw new AppError(409, 'CONFLICT', '该 NPC 已被更新，请重新打开编辑器后再保存');
  }
  if (patch.themeKey && !rulePack.npcTemplates.some((t) => t.key === patch.themeKey)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'NPC 初始预设不存在');
  }
  const before = resolveNpcDefinition(npc, rulePack);
  const nextRow = {
    ...npc, ...patch,
    customTrackConfigJson: patch.customTrackConfig !== undefined ? JSON.stringify(patch.customTrackConfig) : npc.customTrackConfigJson,
    customCoopConfigJson: patch.customCoopConfig !== undefined ? JSON.stringify(patch.customCoopConfig) : npc.customCoopConfigJson,
  };
  // null explicitly restores template inheritance for API compatibility.
  if (patch.customTrackConfig === null) nextRow.customTrackConfigJson = null;
  if (patch.customCoopConfig === null) nextRow.customCoopConfigJson = null;
  const after = resolveNpcDefinition(nextRow, rulePack);
  if (patch.customTrackConfig || patch.customCoopConfig) {
    // The first customization freezes both halves of the effective definition.
    nextRow.customTrackConfigJson = JSON.stringify(after.track);
    nextRow.customCoopConfigJson = JSON.stringify(after.coop);
  }
  if (patch.customTrackConfig !== undefined || patch.customCoopConfig !== undefined || patch.themeKey !== undefined) {
    validateNpcDefinition(after, rulePack);
  }
  const changedMilestones: NpcUpdatePreview['changedMilestones'] = before.track.milestones.filter((old) =>
    JSON.stringify(old) !== JSON.stringify(after.track.milestones.find((m) => m.key === old.key))
  ).map((m) => ({
    key: m.key, title: after.track.milestones.find((n) => n.key === m.key)?.title ?? m.title,
    previousTitle: m.title, removed: !after.track.milestones.some((n) => n.key === m.key),
  }));
  changedMilestones.push(...after.track.milestones.filter((m) => !before.track.milestones.some((old) => old.key === m.key))
    .map((m) => ({ key: m.key, title: m.title, removed: false, added: true })));
  const allAbilities = new Map([...before.coop.abilities, ...after.coop.abilities].map((a) => [a.key, a.name]));
  const changedAbilities = [...allAbilities].filter(([key]) =>
    JSON.stringify(before.coop.abilities.find((a) => a.key === key)) !== JSON.stringify(after.coop.abilities.find((a) => a.key === key))
  ).map(([, name]) => name);
  const progresses = db.select().from(trackProgress).where(and(eq(trackProgress.campaignId, campaignId), eq(trackProgress.trackKey, `npc:${npcId}`))).all();
  const grants = db.select().from(rewardGrants).where(and(eq(rewardGrants.campaignId, campaignId), eq(rewardGrants.trackKey, `npc:${npcId}`))).all();
  const campaignCharacters = db.select().from(characters).where(eq(characters.campaignId, campaignId)).all();
  const preview: NpcUpdatePreview = {
    revision: npc.configRevision, changedMilestones, changedAbilities,
    affectedCharacters: campaignCharacters.filter((c) => progresses.some((p) => p.characterId === c.id) || grants.some((g) => g.characterId === c.id)).map((c) => ({
      id: c.id, name: c.name, progress: progresses.find((p) => p.characterId === c.id)?.progress ?? 0,
      historicalGrants: grants.filter((g) => g.characterId === c.id && changedMilestones.some((m) => m.key === g.milestoneKey)).length,
    })),
    warnings: [],
  };
  if (changedMilestones.some((m) => m.removed)) preview.warnings.push('移除的节点及剧情历史保留在审计与领取记录中，不重新结算已领取奖励。');
  if (after.track.maxProgress != null && progresses.some((p) => p.progress > after.track.maxProgress!)) {
    preview.warnings.push('部分角色当前进度超过新上限；现有进度保留，后续推进受新上限约束。');
  }
  return { npc, patch, before, after, nextRow, preview, grants, rulePack };
}

export function previewNpcUpdate(campaignId: string, npcId: string, actorUserId: string, raw: unknown): NpcUpdatePreview {
  return getDb().transaction((tx) => prepareNpcUpdate(campaignId, npcId, actorUserId, raw, tx as unknown as AppDb).preview);
}

export function saveNpcUpdate(campaignId: string, npcId: string, actorUserId: string, raw: unknown) {
  return getDb().transaction((tx) => {
    const db = tx as unknown as AppDb;
    const { npc, patch, before, after, nextRow, preview, grants, rulePack } = prepareNpcUpdate(campaignId, npcId, actorUserId, raw, db);
    const now = new Date().toISOString();
    // Snapshot old usages before changing/removing abilities, including legacy signature calls.
    const usages = db.select().from(abilityUsageLogs).where(eq(abilityUsageLogs.npcId, npcId)).all();
    for (const usage of usages) {
      if (usage.abilitySnapshotJson) continue;
      const ability = before.coop.abilities.find((a) => a.key === usage.abilityKey) || rulePack.abilities.find((a) => a.key === usage.abilityKey);
      if (ability) db.update(abilityUsageLogs).set({ abilitySnapshotJson: JSON.stringify(ability) }).where(eq(abilityUsageLogs.id, usage.id)).run();
    }
    for (const grant of grants) {
      if (!grant.legacyRuleVersion && preview.changedMilestones.some((m) => m.key === grant.milestoneKey)) {
        db.update(rewardGrants).set({ legacyRuleVersion: `npc:${npcId}:v${npc.configRevision}`, updatedAt: now }).where(eq(rewardGrants.id, grant.id)).run();
      }
    }
    db.update(npcs).set({
      name: nextRow.name.trim(), title: nextRow.title.trim(), organization: nextRow.organization.trim(),
      themeKey: nextRow.themeKey, loreTopic: nextRow.loreTopic.trim(), bio: nextRow.bio.trim(),
      avatarUrl: nextRow.avatarUrl, portraitUrl: nextRow.portraitUrl,
      visible: nextRow.visible, contactable: nextRow.contactable, contactNote: nextRow.contactNote.trim(),
      tagsJson: patch.tags !== undefined ? JSON.stringify(patch.tags) : npc.tagsJson,
      customFieldsJson: patch.customFields !== undefined ? JSON.stringify(patch.customFields) : npc.customFieldsJson,
      customTrackConfigJson: nextRow.customTrackConfigJson,
      customCoopConfigJson: nextRow.customCoopConfigJson,
      configRevision: npc.configRevision + 1, updatedAt: now,
    }).where(eq(npcs.id, npcId)).run();
    syncNpcEvents(db, campaignId, npcId, nextRow.name.trim(), after);
    writeAuditLog({
      campaignId, actorUserId, action: 'NPC_UPDATED', entityType: 'npc', entityId: npcId,
      summary: `更新 NPC「${nextRow.name.trim()}」配置`,
      payload: { patch, before, after, revision: npc.configRevision + 1, impact: preview },
    }, db);
    return { revision: npc.configRevision + 1 };
  });
}
