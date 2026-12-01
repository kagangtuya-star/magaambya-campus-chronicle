import { and, eq, isNull } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import {
  actionRecords,
  npcs,
  researchContributions,
  researchProjects,
  timeWindows,
  trackProgress,
} from '@/db/schema';
import {
  getEffectiveChapterCap,
  validateActionExecution,
  type TrackDef,
} from '@/engine';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import { requireCampaignGm } from './campaign.service';
import {
  buildCharacterEvaluationState,
  requireCharacterAccess,
  resolveNpcTrackDef,
} from './character.service';
import { AppError } from './errors';
import { syncDynamicResourceCaps } from './resource.service';

export function executeCharacterAction(params: {
  campaignId: string;
  characterId: string;
  timeWindowId: string;
  actionKey: string;
  targetId?: string;
  note?: string;
  idempotencyKey: string;
  actorUserId: string;
}) {
  const db = getDb();
  if (!params.idempotencyKey || params.idempotencyKey.trim().length < 4) {
    throw new AppError(400, 'VALIDATION_ERROR', '缺少有效的幂等键 idempotencyKey');
  }

  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { campaign, rulePack, character } = requireCharacterAccess(
      params.campaignId,
      params.characterId,
      params.actorUserId,
      true,
      txDb
    );

    // Idempotency check: return already committed record without re-applying side effects
    const existingAction = tx
      .select()
      .from(actionRecords)
      .where(
        and(
          eq(actionRecords.campaignId, params.campaignId),
          eq(actionRecords.idempotencyKey, params.idempotencyKey)
        )
      )
      .get();
    if (existingAction) {
      return { actionRecord: existingAction, deduplicated: true };
    }

    const actionDef = rulePack.actions.find((a) => a.key === params.actionKey);
    if (!actionDef) {
      throw new AppError(400, 'VALIDATION_ERROR', `规则包中不存在行动类型：${params.actionKey}`);
    }

    const win = tx
      .select()
      .from(timeWindows)
      .where(
        and(
          eq(timeWindows.id, params.timeWindowId),
          eq(timeWindows.campaignId, params.campaignId)
        )
      )
      .get();
    if (!win) {
      throw new AppError(404, 'NOT_FOUND', '未找到指定时间窗口');
    }
    if (win.status !== 'active') {
      throw new AppError(409, 'PRECONDITION_FAILED', `时间窗口「${win.name}」当前未激活，不可执行行动`);
    }

    // Compute remaining quota in this window
    const windowActions = tx
      .select()
      .from(actionRecords)
      .where(
        and(
          eq(actionRecords.characterId, character.id),
          eq(actionRecords.timeWindowId, win.id),
          isNull(actionRecords.correctedByAuditId)
        )
      )
      .all();
    const spentUnits = windowActions.reduce((s, a) => s + a.timeCost, 0);
    const remainingTimeUnits = Math.max(0, win.quotaUnits - spentUnits);

    // Build character state for engine validation
    const { state } = buildCharacterEvaluationState(campaign, character, rulePack, txDb);

    // Resolve target
    let targetTrack: TrackDef | undefined;
    let targetTrackKey: string | undefined;
    let targetCategory = '';
    let targetLabel = '';
    let targetCurrentProgress = 0;
    let targetWindowUsageCount = 0;
    let npcContactable = true;
    let researchProjRow: typeof researchProjects.$inferSelect | undefined;

    if (actionDef.targetType === 'track_category') {
      targetTrack = rulePack.tracks.find(
        (t) => t.key === params.targetId && !t.isTemplate
      );
      if (targetTrack) {
        targetTrackKey = targetTrack.key;
        targetCategory = targetTrack.category;
        targetLabel = targetTrack.name;
        targetCurrentProgress = state.trackProgress[targetTrack.key] ?? 0;
      }
    } else if (actionDef.targetType === 'npc') {
      const npcRow = params.targetId
        ? tx
            .select()
            .from(npcs)
            .where(
              and(
                eq(npcs.id, params.targetId),
                eq(npcs.campaignId, params.campaignId)
              )
            )
            .get()
        : undefined;
      if (!npcRow) {
        throw new AppError(404, 'NOT_FOUND', '未找到目标 NPC');
      }
      npcContactable = npcRow.contactable;
      targetTrack = resolveNpcTrackDef(npcRow, rulePack);
      targetTrackKey = `npc:${npcRow.id}`;
      targetCategory = 'social';
      targetLabel = npcRow.name;
      targetCurrentProgress = state.trackProgress[targetTrackKey] ?? 0;

      // Count across all windows sharing the same limitGroupKey (e.g. split 5+5 vacation)
      const sameGroupWindows = tx
        .select({ id: timeWindows.id })
        .from(timeWindows)
        .where(
          and(
            eq(timeWindows.campaignId, params.campaignId),
            eq(timeWindows.limitGroupKey, win.limitGroupKey)
          )
        )
        .all()
        .map((w) => w.id);

      const groupIdSet = new Set(sameGroupWindows);
      const charSocialActions = tx
        .select()
        .from(actionRecords)
        .where(
          and(
            eq(actionRecords.characterId, character.id),
            eq(actionRecords.actionKey, actionDef.key),
            eq(actionRecords.targetId, npcRow.id),
            isNull(actionRecords.correctedByAuditId)
          )
        )
        .all();
      targetWindowUsageCount = charSocialActions.filter((a) =>
        groupIdSet.has(a.timeWindowId)
      ).length;
    } else if (actionDef.targetType === 'research_project') {
      researchProjRow = params.targetId
        ? tx
            .select()
            .from(researchProjects)
            .where(
              and(
                eq(researchProjects.id, params.targetId),
                eq(researchProjects.campaignId, params.campaignId)
              )
            )
            .get()
        : undefined;
      if (researchProjRow) {
        targetTrack = rulePack.tracks.find((t) => t.key === researchProjRow!.branchKey);
        targetTrackKey = researchProjRow.branchKey;
        targetCategory = targetTrack?.category || 'academic';
        targetLabel = researchProjRow.name;
        targetCurrentProgress = state.trackProgress[targetTrackKey] ?? 0;
      }
    }

    const validation = validateActionExecution({
      rulePack,
      action: actionDef,
      state,
      remainingTimeUnits,
      targetTrack,
      targetTrackKey,
      targetCurrentProgress,
      targetWindowUsageCount,
      npcContactable,
      researchProject: researchProjRow
        ? {
            id: researchProjRow.id,
            status: researchProjRow.status,
            currentProgress: researchProjRow.currentProgress,
            targetProgress: researchProjRow.targetProgress,
            trackKey: researchProjRow.branchKey,
          }
        : undefined,
    });

    if (!validation.allowed) {
      throw new AppError(
        409,
        remainingTimeUnits < actionDef.timeCost
          ? 'INSUFFICIENT_RESOURCE'
          : 'PRECONDITION_FAILED',
        validation.errors.join('；')
      );
    }

    const now = new Date().toISOString();
    let appliedProgressDelta = validation.progressGain;

    // Apply track progress update (capped cleanly if cap exists)
    if (targetTrackKey && appliedProgressDelta > 0) {
      const cap = targetTrack
        ? getEffectiveChapterCap(targetTrack, campaign.currentStage)
        : null;
      const nextVal =
        cap != null
          ? Math.min(cap, targetCurrentProgress + appliedProgressDelta)
          : targetCurrentProgress + appliedProgressDelta;
      appliedProgressDelta = nextVal - targetCurrentProgress;

      const existingProg = tx
        .select()
        .from(trackProgress)
        .where(
          and(
            eq(trackProgress.characterId, character.id),
            eq(trackProgress.trackKey, targetTrackKey)
          )
        )
        .get();

      if (existingProg) {
        tx.update(trackProgress)
          .set({ progress: nextVal, updatedAt: now })
          .where(eq(trackProgress.id, existingProg.id))
          .run();
      } else {
        tx.insert(trackProgress)
          .values({
            id: generateId('tp'),
            campaignId: params.campaignId,
            characterId: character.id,
            trackKey: targetTrackKey,
            category: targetCategory,
            progress: nextVal,
            archived: false,
            updatedAt: now,
          })
          .run();
      }
    }

    const actionId = generateId('act');
    let appliedProjectDelta = 0;

    // If research project action, atomically advance project progress & record contribution
    if (researchProjRow && validation.projectProgressGain > 0) {
      const nextProjProgress = Math.min(
        researchProjRow.targetProgress,
        researchProjRow.currentProgress + validation.projectProgressGain
      );
      appliedProjectDelta = nextProjProgress - researchProjRow.currentProgress;
      const nextStatus =
        nextProjProgress >= researchProjRow.targetProgress
          ? 'completed'
          : researchProjRow.status;

      tx.update(researchProjects)
        .set({
          currentProgress: nextProjProgress,
          status: nextStatus,
          updatedAt: now,
        })
        .where(eq(researchProjects.id, researchProjRow.id))
        .run();

      tx.insert(researchContributions)
        .values({
          id: generateId('rc'),
          campaignId: params.campaignId,
          projectId: researchProjRow.id,
          characterId: character.id,
          actionRecordId: actionId,
          amount: appliedProjectDelta,
          windowLabel: win.name,
          note: (params.note || '').trim(),
          createdAt: now,
        })
        .run();
    }

    const record: typeof actionRecords.$inferInsert = {
      id: actionId,
      campaignId: params.campaignId,
      characterId: character.id,
      timeWindowId: win.id,
      idempotencyKey: params.idempotencyKey,
      actionKey: actionDef.key,
      actionName: actionDef.name,
      targetType: actionDef.targetType,
      targetId: params.targetId ?? null,
      targetLabel,
      timeCost: validation.timeCost,
      progressDelta: appliedProgressDelta,
      projectProgressDelta: appliedProjectDelta,
      note: (params.note || '').trim(),
      correctedByAuditId: null,
      isCorrection: false,
      createdAt: now,
    };

    tx.insert(actionRecords).values(record).run();

    // Sync dynamic resource caps (e.g., coop_points max increases if S crossed threshold, without refilling intraday)
    const afterEval = buildCharacterEvaluationState(campaign, character, rulePack, txDb);
    syncDynamicResourceCaps(
      params.campaignId,
      character.id,
      rulePack,
      afterEval.derived.values,
      txDb
    );

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'ACTION_EXECUTED',
        entityType: 'action_record',
        entityId: actionId,
        summary: `${character.name} 执行「${actionDef.name}」${targetLabel ? ` → ${targetLabel}` : ''}（-${validation.timeCost} TU${appliedProgressDelta ? `，+${appliedProgressDelta} 进度` : ''}）`,
        payload: {
          actionKey: actionDef.key,
          targetId: params.targetId,
          timeCost: validation.timeCost,
          progressDelta: appliedProgressDelta,
          projectProgressDelta: appliedProjectDelta,
        },
      },
      txDb
    );

    return { actionRecord: record, deduplicated: false };
  });
}

/**
 * GM audited reversal/correction of a previously executed action.
 * Never deletes original record; marks original with correctedByAuditId and reverses progress & project contribution atomically.
 */
export function gmCorrectAction(params: {
  campaignId: string;
  actionId: string;
  reason: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { campaign, rulePack } = requireCampaignGm(
      params.campaignId,
      params.actorUserId,
      txDb
    );

    const orig = tx
      .select()
      .from(actionRecords)
      .where(
        and(
          eq(actionRecords.id, params.actionId),
          eq(actionRecords.campaignId, params.campaignId)
        )
      )
      .get();
    if (!orig) throw new AppError(404, 'NOT_FOUND', '未找到该行动记录');
    if (orig.correctedByAuditId) {
      throw new AppError(409, 'CONFLICT', '该行动记录已经被修正过');
    }

    const now = new Date().toISOString();
    const auditId = writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'GM_ACTION_CORRECTED',
        entityType: 'action_record',
        entityId: orig.id,
        summary: `GM 冲正行动「${orig.actionName} → ${orig.targetLabel}」：${params.reason}`,
        payload: { originalActionId: orig.id, reason: params.reason },
      },
      txDb
    );

    // Mark original as corrected
    tx.update(actionRecords)
      .set({ correctedByAuditId: auditId })
      .where(eq(actionRecords.id, orig.id))
      .run();

    // Reverse track progress if applicable
    if (orig.progressDelta !== 0) {
      let trackKey: string | null = null;
      if (orig.targetType === 'track_category') trackKey = orig.targetId;
      else if (orig.targetType === 'npc' && orig.targetId) trackKey = `npc:${orig.targetId}`;
      else if (orig.targetType === 'research_project' && orig.targetId) {
        const proj = tx
          .select()
          .from(researchProjects)
          .where(eq(researchProjects.id, orig.targetId))
          .get();
        if (proj) trackKey = proj.branchKey;
      }

      if (trackKey) {
        const prog = tx
          .select()
          .from(trackProgress)
          .where(
            and(
              eq(trackProgress.characterId, orig.characterId),
              eq(trackProgress.trackKey, trackKey)
            )
          )
          .get();
        if (prog) {
          tx.update(trackProgress)
            .set({
              progress: Math.max(0, prog.progress - orig.progressDelta),
              updatedAt: now,
            })
            .where(eq(trackProgress.id, prog.id))
            .run();
        }
      }
    }

    // Reverse project progress if applicable
    if (orig.projectProgressDelta !== 0 && orig.targetId) {
      const proj = tx
        .select()
        .from(researchProjects)
        .where(eq(researchProjects.id, orig.targetId))
        .get();
      if (proj) {
        const nextVal = Math.max(0, proj.currentProgress - orig.projectProgressDelta);
        tx.update(researchProjects)
          .set({
            currentProgress: nextVal,
            status: nextVal < proj.targetProgress && proj.status === 'completed' ? 'active' : proj.status,
            updatedAt: now,
          })
          .where(eq(researchProjects.id, proj.id))
          .run();
        tx.delete(researchContributions)
          .where(eq(researchContributions.actionRecordId, orig.id))
          .run();
      }
    }

    // Insert compensating audit trail record (timeCost = 0 because original is excluded by correctedByAuditId)
    tx.insert(actionRecords)
      .values({
        id: generateId('act'),
        campaignId: params.campaignId,
        characterId: orig.characterId,
        timeWindowId: orig.timeWindowId,
        idempotencyKey: `correction_${orig.id}_${auditId}`,
        actionKey: orig.actionKey,
        actionName: `[冲正] ${orig.actionName}`,
        targetType: orig.targetType,
        targetId: orig.targetId,
        targetLabel: orig.targetLabel,
        timeCost: 0,
        progressDelta: -orig.progressDelta,
        projectProgressDelta: -orig.projectProgressDelta,
        note: `GM 修正原因：${params.reason}`,
        correctedByAuditId: null,
        isCorrection: true,
        createdAt: now,
      })
      .run();

    // Resync dynamic caps
    const { character } = requireCharacterAccess(
      params.campaignId,
      orig.characterId,
      params.actorUserId,
      true,
      txDb
    );
    const afterEval = buildCharacterEvaluationState(campaign, character, rulePack, txDb);
    syncDynamicResourceCaps(
      params.campaignId,
      character.id,
      rulePack,
      afterEval.derived.values,
      txDb
    );

    return { auditId };
  });
}

export function gmAdjustTrackProgress(params: {
  campaignId: string;
  characterId: string;
  trackKey: string;
  delta: number;
  reason: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { campaign, rulePack } = requireCampaignGm(
      params.campaignId,
      params.actorUserId,
      txDb
    );
    const { character } = requireCharacterAccess(
      params.campaignId,
      params.characterId,
      params.actorUserId,
      true,
      txDb
    );
    const trackDef = rulePack.tracks.find((t) => t.key === params.trackKey);
    const category = params.trackKey.startsWith('npc:')
      ? 'social'
      : trackDef?.category || 'custom';

    const existing = tx
      .select()
      .from(trackProgress)
      .where(
        and(
          eq(trackProgress.characterId, character.id),
          eq(trackProgress.trackKey, params.trackKey)
        )
      )
      .get();

    const before = existing?.progress ?? 0;
    const after = Math.max(0, before + params.delta);
    const now = new Date().toISOString();

    if (existing) {
      tx.update(trackProgress)
        .set({ progress: after, updatedAt: now })
        .where(eq(trackProgress.id, existing.id))
        .run();
    } else {
      tx.insert(trackProgress)
        .values({
          id: generateId('tp'),
          campaignId: params.campaignId,
          characterId: character.id,
          trackKey: params.trackKey,
          category,
          progress: after,
          archived: false,
          updatedAt: now,
        })
        .run();
    }

    const afterEval = buildCharacterEvaluationState(campaign, character, rulePack, txDb);
    syncDynamicResourceCaps(
      params.campaignId,
      character.id,
      rulePack,
      afterEval.derived.values,
      txDb
    );

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'GM_PROGRESS_ADJUSTED',
        entityType: 'track_progress',
        entityId: `${character.id}:${params.trackKey}`,
        summary: `GM 调整 ${character.name} 轨道 ${params.trackKey}：${before} → ${after}（${params.reason}）`,
        payload: { before, after, delta: params.delta, reason: params.reason },
      },
      txDb
    );

    return { before, after };
  });
}
