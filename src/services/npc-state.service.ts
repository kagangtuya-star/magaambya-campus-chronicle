import { asc, eq } from 'drizzle-orm';
import type { AppDb } from '@/db';
import { abilityUsageLogs, npcEvents, npcs } from '@/db/schema';
import { evaluateTrackMilestones, getEffectiveChapterCap } from '@/engine/milestones';
import { aggregateAbilityCosts, evaluateNpcAbility, getNpcDailyLimit, wasSignatureUsage } from '@/engine/npc';
import { resolveNpcDefinition } from '@/lib/npc-presets';
import type { CharacterEvaluationState, RulePackConfig } from '@/engine/types';
import type { NpcWithStateDTO } from '@/lib/view-models';

export function buildNpcWithState(params: {
  row: typeof npcs.$inferSelect; rulePack: RulePackConfig; stage: number;
  state?: CharacterEvaluationState; usages?: Array<typeof abilityUsageLogs.$inferSelect>;
  windowInteractionsUsed?: number; db: AppDb;
}): NpcWithStateDTO {
  const { row, rulePack, stage, state, db } = params;
  const definition = resolveNpcDefinition(row, rulePack);
  const trackKey = `npc:${row.id}`;
  const progress = state?.trackProgress[trackKey] ?? 0;
  const usages = (params.usages ?? []).filter((u) => u.npcId === row.id);
  const activeEvents = new Set(definition.track.milestones.map((m) => m.requiresStoryEventKey).filter(Boolean));
  const events = db.select().from(npcEvents).where(eq(npcEvents.npcId, row.id)).orderBy(asc(npcEvents.sortOrder)).all();
  return {
    id: row.id, campaignId: row.campaignId, name: row.name, title: row.title,
    organization: row.organization, tags: JSON.parse(row.tagsJson || '[]'),
    themeKey: row.themeKey, loreTopic: row.loreTopic, avatarUrl: row.avatarUrl,
    portraitUrl: row.portraitUrl, bio: row.bio, visible: row.visible,
    contactable: row.contactable, contactNote: row.contactNote,
    customFields: JSON.parse(row.customFieldsJson || '{}'),
    coopConfig: definition.coop, configRevision: row.configRevision,
    customized: Boolean(row.customTrackConfigJson || row.customCoopConfigJson),
    track: definition.track, progress,
    effectiveCap: getEffectiveChapterCap(definition.track, stage),
    windowInteractionsUsed: params.windowInteractionsUsed ?? 0,
    giftUsedThisVolume: Boolean(state?.flags[`gift_used:${row.id}:vol_${stage}`]),
    dailyCoopCallsUsed: usages.length,
    dailyCoopCallsMax: getNpcDailyLimit(definition.coop, trackKey, state),
    dailySignatureUsed: usages.some((u) => wasSignatureUsage(u, [...definition.coop.abilities, ...rulePack.abilities])),
    milestones: state ? evaluateTrackMilestones(definition.track, progress, state, { npcId: row.id, trackKeyOverride: trackKey }) : [],
    events: events.filter((ev) => activeEvents.has(ev.eventKey)).map((ev) => ({
      id: ev.id, eventKey: ev.eventKey, title: ev.title, description: ev.description,
      milestoneThreshold: ev.milestoneThreshold,
      completedForCharacter: Boolean(state?.completedEvents.has(`npc:${row.id}:${ev.eventKey}`)),
    })),
    abilities: definition.coop.abilities.map((ab) => ({
      key: ab.key, name: ab.name, tier: ab.tier || 'feature', actionCost: ab.actionCost || '',
      description: ab.description, enhancedTier1Desc: ab.enhancedTier1Desc,
      enhancedTier2Desc: ab.enhancedTier2Desc, isSignaturePerNpc: Boolean(ab.isSignaturePerNpc),
      dailyLimit: ab.dailyLimit,
      resourceCosts: aggregateAbilityCosts(ab.resourceCosts ?? []),
      enhancedResourceCosts: ab.enhancedResourceCosts ? aggregateAbilityCosts(ab.enhancedResourceCosts) : undefined,
      coopCost: (ab.resourceCosts ?? []).filter((c) => c.resourceKey === 'coop_points').reduce((n, c) => n + c.amount, 0),
      enhancedCost: (ab.enhancedResourceCosts ?? []).filter((c) => c.resourceKey === 'coop_points').reduce((n, c) => n + c.amount, 0),
      ...evaluateNpcAbility({ ability: ab, definition, state, usages, contactable: row.contactable }),
    })),
  };
}
