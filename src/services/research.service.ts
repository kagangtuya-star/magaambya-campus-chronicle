import { and, eq } from 'drizzle-orm';
import { getDb, type AppDb } from '@/db';
import { researchProjects } from '@/db/schema';
import { generateId } from '@/lib/id';
import { writeAuditLog } from './audit.service';
import { requireCampaignGm, requireCampaignMembership } from './campaign.service';
import { requireCharacterAccess } from './character.service';
import { AppError } from './errors';

export function createResearchProject(params: {
  campaignId: string;
  actorUserId: string;
  creatorCharacterId?: string;
  name: string;
  branchKey: string;
  scaleKey: string;
  targetProgress: number;
  outcomeType: 'spell' | 'feat' | 'item' | 'custom';
  outcomeSummary: string;
  specDetails?: string;
}) {
  const db = getDb();
  const { member, rulePack } = requireCampaignMembership(
    params.campaignId,
    params.actorUserId,
    db
  );
  const validBranch = rulePack.tracks.find((t) => t.key === params.branchKey);
  if (!validBranch) {
    throw new AppError(400, 'VALIDATION_ERROR', `无效的研究专业：${params.branchKey}`);
  }
  if (params.targetProgress < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', '项目目标进度必须大于 0');
  }

  const now = new Date().toISOString();
  const id = generateId('prj');
  const status = member.role === 'gm' ? 'active' : 'pending_approval';

  db.transaction((tx) => {
    tx.insert(researchProjects)
      .values({
        id,
        campaignId: params.campaignId,
        name: params.name.trim(),
        branchKey: params.branchKey,
        scaleKey: params.scaleKey,
        targetProgress: params.targetProgress,
        currentProgress: 0,
        status,
        outcomeType: params.outcomeType,
        outcomeSummary: params.outcomeSummary.trim(),
        specDetails: (params.specDetails || '').trim(),
        creatorCharacterId: params.creatorCharacterId ?? null,
        claimedByJson: '[]',
        createdAt: now,
        updatedAt: now,
      })
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'RESEARCH_PROJECT_CREATED',
        entityType: 'research_project',
        entityId: id,
        summary: `登记研究项目「${params.name.trim()}」（${validBranch.name}，目标 ${params.targetProgress} 点）`,
        payload: { status, outcomeType: params.outcomeType },
      },
      tx as unknown as AppDb
    );
  });

  return { id, status };
}

export function updateResearchProjectStatus(params: {
  campaignId: string;
  projectId: string;
  status: 'draft' | 'pending_approval' | 'active' | 'completed' | 'archived';
  actorUserId: string;
}) {
  const db = getDb();
  requireCampaignGm(params.campaignId, params.actorUserId, db);
  const proj = db
    .select()
    .from(researchProjects)
    .where(
      and(
        eq(researchProjects.id, params.projectId),
        eq(researchProjects.campaignId, params.campaignId)
      )
    )
    .get();
  if (!proj) throw new AppError(404, 'NOT_FOUND', '未找到研究项目');

  db.transaction((tx) => {
    tx.update(researchProjects)
      .set({ status: params.status, updatedAt: new Date().toISOString() })
      .where(eq(researchProjects.id, proj.id))
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'RESEARCH_PROJECT_STATUS_UPDATED',
        entityType: 'research_project',
        entityId: proj.id,
        summary: `研究项目「${proj.name}」状态变更：${proj.status} → ${params.status}`,
      },
      tx as unknown as AppDb
    );
  });
}

export function claimResearchOutcome(params: {
  campaignId: string;
  projectId: string;
  characterId: string;
  actorUserId: string;
}) {
  const db = getDb();
  return db.transaction((tx) => {
    const txDb = tx as unknown as AppDb;
    const { character } = requireCharacterAccess(
      params.campaignId,
      params.characterId,
      params.actorUserId,
      true,
      txDb
    );
    const proj = tx
      .select()
      .from(researchProjects)
      .where(
        and(
          eq(researchProjects.id, params.projectId),
          eq(researchProjects.campaignId, params.campaignId)
        )
      )
      .get();
    if (!proj) throw new AppError(404, 'NOT_FOUND', '未找到研究项目');
    if (proj.status !== 'completed') {
      throw new AppError(409, 'PRECONDITION_FAILED', '项目尚未完成，无法领取成果');
    }
    const claimed = JSON.parse(proj.claimedByJson || '[]') as string[];
    if (claimed.includes(character.id)) {
      throw new AppError(409, 'CONFLICT', '该角色已领取此项目成果');
    }
    claimed.push(character.id);
    tx.update(researchProjects)
      .set({
        claimedByJson: JSON.stringify(claimed),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(researchProjects.id, proj.id))
      .run();

    writeAuditLog(
      {
        campaignId: params.campaignId,
        actorUserId: params.actorUserId,
        action: 'RESEARCH_OUTCOME_CLAIMED',
        entityType: 'research_project',
        entityId: proj.id,
        summary: `${character.name} 领取研究成果「${proj.name}」`,
      },
      txDb
    );

    return { claimedByCharacterIds: claimed };
  });
}
