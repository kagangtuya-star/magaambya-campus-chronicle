import { and, asc, eq, gt } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import { campaigns, timeWindows } from '@/db/schema';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import { requireCampaignGm } from './campaign.service';
import { AppError } from './errors';

export function activateTimeWindow(params: {
  campaignId: string;
  windowId: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    requireCampaignGm(params.campaignId, params.actorUserId, txDb);
    const target = tx
      .select()
      .from(timeWindows)
      .where(
        and(
          eq(timeWindows.id, params.windowId),
          eq(timeWindows.campaignId, params.campaignId)
        )
      )
      .get();
    if (!target) throw new AppError(404, 'NOT_FOUND', '未找到时间窗口');

    const all = tx
      .select()
      .from(timeWindows)
      .where(eq(timeWindows.campaignId, params.campaignId))
      .orderBy(asc(timeWindows.sequenceOrder))
      .all();

    for (const w of all) {
      const nextStatus =
        w.id === target.id
          ? 'active'
          : w.sequenceOrder < target.sequenceOrder
            ? 'closed'
            : 'upcoming';
      if (w.status !== nextStatus) {
        tx.update(timeWindows)
          .set({ status: nextStatus })
          .where(eq(timeWindows.id, w.id))
          .run();
      }
    }

    // Keep campaign currentStage synchronized with volumeNumber if advancing
    tx.update(campaigns)
      .set({
        currentStage: target.volumeNumber,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(campaigns.id, params.campaignId))
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'TIME_WINDOW_ACTIVATED',
        entityType: 'time_window',
        entityId: target.id,
        summary: `切换当前时间窗口为「第 ${target.volumeNumber} 卷 · ${target.name}」`,
      },
      txDb
    );
  });
}

/**
 * Splits a 10-unit vacation window into two 5-unit halves sharing the SAME limitGroupKey
 * so total quota stays 10 and per-NPC interaction cap remains 2 across both halves!
 */
export function splitVacationWindow(params: {
  campaignId: string;
  windowId: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    requireCampaignGm(params.campaignId, params.actorUserId, txDb);
    const win = tx
      .select()
      .from(timeWindows)
      .where(
        and(
          eq(timeWindows.id, params.windowId),
          eq(timeWindows.campaignId, params.campaignId)
        )
      )
      .get();
    if (!win) throw new AppError(404, 'NOT_FOUND', '未找到假期窗口');
    if (win.windowType !== 'vacation' || win.quotaUnits < 2) {
      throw new AppError(409, 'PRECONDITION_FAILED', '仅可拆分具备足够额度的假期窗口');
    }

    const firstHalf = Math.floor(win.quotaUnits / 2);
    const secondHalf = win.quotaUnits - firstHalf;

    // Shift subsequent windows' sequenceOrder by +1
    const later = tx
      .select()
      .from(timeWindows)
      .where(
        and(
          eq(timeWindows.campaignId, params.campaignId),
          gt(timeWindows.sequenceOrder, win.sequenceOrder)
        )
      )
      .all();
    for (const l of later) {
      tx.update(timeWindows)
        .set({ sequenceOrder: l.sequenceOrder + 1 })
        .where(eq(timeWindows.id, l.id))
        .run();
    }

    tx.update(timeWindows)
      .set({
        name: `${win.name}（上段）`,
        quotaUnits: firstHalf,
      })
      .where(eq(timeWindows.id, win.id))
      .run();

    const secondId = generateId('tw');
    tx.insert(timeWindows)
      .values({
        id: secondId,
        campaignId: params.campaignId,
        volumeNumber: win.volumeNumber,
        sequenceOrder: win.sequenceOrder + 1,
        windowType: 'vacation',
        limitGroupKey: win.limitGroupKey, // Shared limit group preserves max 2 NPC interactions across both halves!
        name: `${win.name}（下段）`,
        quotaUnits: secondHalf,
        status: 'upcoming',
        createdAt: new Date().toISOString(),
      })
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'VACATION_WINDOW_SPLIT',
        entityType: 'time_window',
        entityId: win.id,
        summary: `拆分「${win.name}」为两段（${firstHalf}+${secondHalf} TU，共享同一假期 NPC 交往上限）`,
      },
      txDb
    );

    return { firstHalfId: win.id, secondHalfId: secondId };
  });
}
