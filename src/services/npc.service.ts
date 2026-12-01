import { and, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import {
  characterEventCompletions,
  characters,
  npcEvents,
  npcs,
} from '@/db/schema';
import type { TrackDef } from '@/engine';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import { requireCampaignGm } from './campaign.service';
import { requireCharacterAccess } from './character.service';
import { AppError } from './errors';

export function createNpc(params: {
  campaignId: string;
  actorUserId: string;
  name: string;
  title?: string;
  organization?: string;
  themeKey?: string | null;
  loreTopic?: string;
  bio?: string;
  avatarUrl?: string | null;
  portraitUrl?: string | null;
  tags?: string[];
  visible?: boolean;
  contactable?: boolean;
  contactNote?: string;
  customFields?: Record<string, string>;
  customTrackConfig?: TrackDef | null;
}) {
  const db = getDb();
  const { rulePack } = requireCampaignGm(params.campaignId, params.actorUserId, db);
  const now = new Date().toISOString();
  const npcId = generateId('npc');

  const tpl = rulePack.npcTemplates.find((t) => t.key === params.themeKey);
  const trackTpl =
    params.customTrackConfig ||
    rulePack.tracks.find((t) => t.key === (tpl?.trackTemplateKey || 'npc_coop_default'));

  db.transaction((tx) => {
    tx.insert(npcs)
      .values({
        id: npcId,
        campaignId: params.campaignId,
        name: params.name.trim(),
        title: (params.title || '').trim(),
        organization: (params.organization || '').trim(),
        tagsJson: JSON.stringify(params.tags ?? []),
        themeKey: params.themeKey ?? null,
        loreTopic: (params.loreTopic || '').trim(),
        avatarUrl: params.avatarUrl ?? null,
        portraitUrl: params.portraitUrl ?? null,
        bio: (params.bio || '').trim(),
        visible: params.visible ?? true,
        contactable: params.contactable ?? true,
        contactNote: (params.contactNote || '').trim(),
        customFieldsJson: JSON.stringify(params.customFields ?? {}),
        customTrackConfigJson: params.customTrackConfig
          ? JSON.stringify(params.customTrackConfig)
          : null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    // Provision independent personal story events matching milestones
    if (trackTpl) {
      let order = 1;
      for (const ms of trackTpl.milestones) {
        if (ms.requiresStoryEventKey) {
          tx.insert(npcEvents)
            .values({
              id: generateId('nev'),
              campaignId: params.campaignId,
              npcId,
              eventKey: ms.requiresStoryEventKey,
              title: `${params.name.trim()} · ${ms.title} 个人剧情`,
              description: ms.description,
              milestoneThreshold: ms.threshold,
              sortOrder: order++,
            })
            .run();
        }
      }
    }

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'NPC_CREATED',
        entityType: 'npc',
        entityId: npcId,
        summary: `创建 NPC「${params.name.trim()}」`,
        payload: { themeKey: params.themeKey, loreTopic: params.loreTopic },
      },
      tx as unknown as AppDb
    );
  });

  return { id: npcId };
}

export function updateNpc(
  campaignId: string,
  npcId: string,
  actorUserId: string,
  patch: {
    name?: string;
    title?: string;
    organization?: string;
    themeKey?: string | null;
    loreTopic?: string;
    bio?: string;
    avatarUrl?: string | null;
    portraitUrl?: string | null;
    tags?: string[];
    visible?: boolean;
    contactable?: boolean;
    contactNote?: string;
    customFields?: Record<string, string>;
    customTrackConfig?: TrackDef | null;
  }
) {
  const db = getDb();
  requireCampaignGm(campaignId, actorUserId, db);
  const npc = db
    .select()
    .from(npcs)
    .where(and(eq(npcs.id, npcId), eq(npcs.campaignId, campaignId)))
    .get();
  if (!npc) throw new AppError(404, 'NOT_FOUND', '未找到 NPC');

  const now = new Date().toISOString();
  db.transaction((tx) => {
    tx.update(npcs)
      .set({
        name: patch.name !== undefined ? patch.name.trim() : npc.name,
        title: patch.title !== undefined ? patch.title.trim() : npc.title,
        organization:
          patch.organization !== undefined ? patch.organization.trim() : npc.organization,
        themeKey: patch.themeKey !== undefined ? patch.themeKey : npc.themeKey,
        loreTopic: patch.loreTopic !== undefined ? patch.loreTopic.trim() : npc.loreTopic,
        bio: patch.bio !== undefined ? patch.bio.trim() : npc.bio,
        avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : npc.avatarUrl,
        portraitUrl: patch.portraitUrl !== undefined ? patch.portraitUrl : npc.portraitUrl,
        tagsJson: patch.tags !== undefined ? JSON.stringify(patch.tags) : npc.tagsJson,
        visible: patch.visible !== undefined ? patch.visible : npc.visible,
        contactable: patch.contactable !== undefined ? patch.contactable : npc.contactable,
        contactNote:
          patch.contactNote !== undefined ? patch.contactNote.trim() : npc.contactNote,
        customFieldsJson:
          patch.customFields !== undefined
            ? JSON.stringify(patch.customFields)
            : npc.customFieldsJson,
        customTrackConfigJson:
          patch.customTrackConfig !== undefined
            ? patch.customTrackConfig
              ? JSON.stringify(patch.customTrackConfig)
              : null
            : npc.customTrackConfigJson,
        updatedAt: now,
      })
      .where(eq(npcs.id, npcId))
      .run();

    writeAuditLog(
      {
        campaignId,
        actorUserId,
        action: 'NPC_UPDATED',
        entityType: 'npc',
        entityId: npcId,
        summary: `更新 NPC「${patch.name ?? npc.name}」配置`,
        payload: patch as Record<string, unknown>,
      },
      tx as unknown as AppDb
    );
  });
}

export function deleteNpc(campaignId: string, npcId: string, actorUserId: string) {
  const db = getDb();
  requireCampaignGm(campaignId, actorUserId, db);
  const npc = db
    .select()
    .from(npcs)
    .where(and(eq(npcs.id, npcId), eq(npcs.campaignId, campaignId)))
    .get();
  if (!npc) throw new AppError(404, 'NOT_FOUND', '未找到 NPC');

  db.transaction((tx) => {
    tx.delete(npcs).where(eq(npcs.id, npcId)).run();
    writeAuditLog(
      {
        campaignId,
        actorUserId,
        action: 'NPC_DELETED',
        entityType: 'npc',
        entityId: npcId,
        summary: `删除 NPC「${npc.name}」`,
      },
      tx as unknown as AppDb
    );
  });
}

export function setCharacterStoryEventCompletion(params: {
  campaignId: string;
  characterId: string;
  npcId: string;
  eventKey: string;
  completed: boolean;
  actorUserId: string;
  note?: string;
}) {
  const db = getDb();
  requireCharacterAccess(
    params.campaignId,
    params.characterId,
    params.actorUserId,
    true,
    db
  );
  const npc = db
    .select()
    .from(npcs)
    .where(and(eq(npcs.id, params.npcId), eq(npcs.campaignId, params.campaignId)))
    .get();
  if (!npc) throw new AppError(404, 'NOT_FOUND', '未找到 NPC');

  const compositeKey = `npc:${params.npcId}:${params.eventKey}`;
  const now = new Date().toISOString();

  db.transaction((tx) => {
    const existing = tx
      .select()
      .from(characterEventCompletions)
      .where(
        and(
          eq(characterEventCompletions.characterId, params.characterId),
          eq(characterEventCompletions.eventKey, compositeKey)
        )
      )
      .get();

    if (params.completed && !existing) {
      tx.insert(characterEventCompletions)
        .values({
          id: generateId('cev'),
          campaignId: params.campaignId,
          characterId: params.characterId,
          eventKey: compositeKey,
          note: params.note || '',
          completedAt: now,
        })
        .run();
    } else if (!params.completed && existing) {
      tx.delete(characterEventCompletions)
        .where(eq(characterEventCompletions.id, existing.id))
        .run();
    }

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: params.completed ? 'STORY_EVENT_COMPLETED' : 'STORY_EVENT_UNMARKED',
        entityType: 'npc_event',
        entityId: compositeKey,
        summary: `${params.completed ? '完成' : '取消'} ${npc.name} 剧情事件 (${params.eventKey})`,
      },
      tx as unknown as AppDb
    );
  });
}

export function recordNpcGiftForVolume(params: {
  campaignId: string;
  characterId: string;
  npcId: string;
  actorUserId: string;
}) {
  const db = getDb();
  const { campaign, character } = requireCharacterAccess(
    params.campaignId,
    params.characterId,
    params.actorUserId,
    true,
    db
  );
  const npc = db
    .select()
    .from(npcs)
    .where(and(eq(npcs.id, params.npcId), eq(npcs.campaignId, params.campaignId)))
    .get();
  if (!npc) throw new AppError(404, 'NOT_FOUND', '未找到 NPC');

  const flags = JSON.parse(character.flagsJson || '{}') as Record<
    string,
    boolean | string | number
  >;
  const flagKey = `gift_used:${params.npcId}:vol_${campaign.currentStage}`;
  if (flags[flagKey]) {
    throw new AppError(409, 'CONFLICT', '本卷已对该 NPC 使用过礼物加值（每卷限 1 次）');
  }
  flags[flagKey] = true;

  db.transaction((tx) => {
    tx.update(characters)
      .set({ flagsJson: JSON.stringify(flags), updatedAt: new Date().toISOString() })
      .where(eq(characters.id, character.id))
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'NPC_GIFT_RECORDED',
        entityType: 'npc',
        entityId: npc.id,
        summary: `${character.name} 向 ${npc.name} 赠送偏好礼物（第 ${campaign.currentStage} 卷 +1 场景加值，不增加关系进度）`,
      },
      tx as unknown as AppDb
    );
  });
}
