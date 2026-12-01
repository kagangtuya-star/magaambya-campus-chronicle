import { desc, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import { auditLogs, users } from '@/db/schema';
import { generateId } from '@/lib/id';
import type { AuditLogDTO } from '@/lib/view-models';

export function writeAuditLog(
  params: {
    campaignId: string | null;
    actorUserId: string | null;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    payload?: Record<string, unknown>;
  },
  db: AppDb = getDb()
): string {
  const id = generateId('aud');
  db.insert(auditLogs)
    .values({
      id,
      campaignId: params.campaignId,
      actorUserId: params.actorUserId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: params.summary,
      payloadJson: JSON.stringify(params.payload ?? {}),
      createdAt: new Date().toISOString(),
    })
    .run();
  return id;
}

export function listCampaignAuditLogs(
  campaignId: string,
  limit = 80
): AuditLogDTO[] {
  const db = getDb();
  const rows = db
    .select({
      id: auditLogs.id,
      actorUserId: auditLogs.actorUserId,
      actorName: users.displayName,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      summary: auditLogs.summary,
      payloadJson: auditLogs.payloadJson,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorUserId, users.id))
    .where(eq(auditLogs.campaignId, campaignId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .all();

  return rows.map((r) => ({
    id: r.id,
    actorUserId: r.actorUserId,
    actorName: r.actorName || '系统',
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    summary: r.summary,
    payload: JSON.parse(r.payloadJson || '{}'),
    createdAt: r.createdAt,
  }));
}
