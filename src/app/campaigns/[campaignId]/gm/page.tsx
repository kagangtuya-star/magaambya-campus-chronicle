'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import type { MigrationImpactReport, RulePackConfig } from '@/engine/types';
import type { AuditLogDTO } from '@/lib/view-models';
import type { NpcUpdatePreview } from '@/lib/npc-input';
import { useCampaignWorkspace } from '@/components/layout/CampaignWorkspaceProvider';
import { GmFoundryView } from '@/components/gm/GmFoundryView';

export default function CampaignGmPage() {
  const { workspace, refresh } = useCampaignWorkspace();
  const cid = workspace.campaign.id;
  const [auditLogs, setAuditLogs] = useState<AuditLogDTO[]>([]);

  const loadAudit = useCallback(async () => {
    try {
      const res = await apiFetch<{ logs: AuditLogDTO[] }>(
        `/api/campaigns/${cid}/audit`
      );
      setAuditLogs(res.logs);
    } catch {
      // ignore if non-gm
    }
  }, [cid]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit, workspace.recentActions.length]);

  if (workspace.campaign.role !== 'gm') {
    return (
      <div className="ak-slab p-8 text-center space-y-2">
        <div className="font-display font-bold text-lg text-[#d63a2f]">需要 GM 权限</div>
        <p className="text-xs text-[#4e5552]">
          你当前在本战役中的身份为玩家，仅 GM 可访问规则与战役工坊。
        </p>
      </div>
    );
  }

  return (
    <GmFoundryView
      workspace={workspace}
      auditLogs={auditLogs}
      onSaveRulePack={async (pack: RulePackConfig, summary: string) => {
        await apiFetch(`/api/campaigns/${cid}/rules`, {
          method: 'PUT',
          body: JSON.stringify({ rulePack: pack, summary }),
        });
        await refresh();
        await loadAudit();
      }}
      onPreviewUpgrade={async (pack: RulePackConfig) => {
        const res = await apiFetch<{ report: MigrationImpactReport }>(
          `/api/campaigns/${cid}/rules/preview`,
          {
            method: 'POST',
            body: JSON.stringify({ rulePack: pack }),
          }
        );
        return res.report;
      }}
      onApplyUpgrade={async (pack: RulePackConfig) => {
        await apiFetch(`/api/campaigns/${cid}/rules`, {
          method: 'PUT',
          body: JSON.stringify({ rulePack: pack }),
        });
        await refresh();
        await loadAudit();
      }}
      onCreateCharacter={async (payload) => {
        await apiFetch(`/api/campaigns/${cid}/characters`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await refresh();
        await loadAudit();
      }}
      onUpdateCharacter={async (charId, payload) => {
        await apiFetch(`/api/campaigns/${cid}/characters/${charId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        await refresh();
        await loadAudit();
      }}
      onCreateNpc={async (payload) => {
        await apiFetch(`/api/campaigns/${cid}/npcs`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await refresh();
        await loadAudit();
      }}
      onUpdateNpc={async (npcId, payload) => {
        await apiFetch(`/api/campaigns/${cid}/npcs/${npcId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        await refresh();
        await loadAudit();
      }}
      onPreviewNpcUpdate={async (npcId, payload) => {
        const response = await apiFetch<{ report: NpcUpdatePreview }>(`/api/campaigns/${cid}/npcs/${npcId}/preview`, {
          method: 'POST', body: JSON.stringify(payload),
        });
        return response.report;
      }}
      onDeleteNpc={async (npcId) => {
        await apiFetch(`/api/campaigns/${cid}/npcs/${npcId}`, {
          method: 'DELETE',
        });
        await refresh();
        await loadAudit();
      }}
      onApproveGrant={async (grantId) => {
        await apiFetch(`/api/campaigns/${cid}/rewards/${grantId}/review`, {
          method: 'POST',
          body: JSON.stringify({ approve: true }),
        });
        await refresh();
        await loadAudit();
      }}
      onRejectGrant={async (grantId, reason) => {
        await apiFetch(`/api/campaigns/${cid}/rewards/${grantId}/review`, {
          method: 'POST',
          body: JSON.stringify({ approve: false, reason }),
        });
        await refresh();
        await loadAudit();
      }}
      onUpdateCampaign={async (payload) => {
        await apiFetch(`/api/campaigns/${cid}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        await refresh();
        await loadAudit();
      }}
      onAddMember={async (username, role) => {
        await apiFetch(`/api/campaigns/${cid}/members`, {
          method: 'POST',
          body: JSON.stringify({ username, role }),
        });
        await refresh();
        await loadAudit();
      }}
      onUploadFile={async (file: File) => {
        const form = new FormData();
        form.append('file', file);
        form.append('campaignId', cid);
        const res = await apiFetch<{ url: string }>('/api/uploads', {
          method: 'POST',
          body: form,
        });
        return res.url;
      }}
      onAdjustProgress={async (payload) => {
        await apiFetch(`/api/campaigns/${cid}/tracks/adjust`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await refresh();
        await loadAudit();
      }}
    />
  );
}
