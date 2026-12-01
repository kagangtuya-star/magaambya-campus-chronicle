'use client';

import React from 'react';
import { apiFetch } from '@/lib/api-client';
import { useCampaignWorkspace } from '@/components/layout/CampaignWorkspaceProvider';
import { ResearchAtelierView } from '@/components/research/ResearchAtelierView';

export default function CampaignResearchPage() {
  const { workspace, refresh, openActionModal, flashMessage } = useCampaignWorkspace();
  const cid = workspace.campaign.id;

  return (
    <ResearchAtelierView
      workspace={workspace}
      onOpenActionModal={openActionModal}
      onCreateProject={async (payload) => {
        await apiFetch(`/api/campaigns/${cid}/research`, {
          method: 'POST',
          body: JSON.stringify({
            creatorCharacterId: workspace.activeCharacter?.id,
            ...payload,
          }),
        });
        await refresh();
        flashMessage('研究项目已登记');
      }}
      onUpdateProjectStatus={async (projectId, status) => {
        await apiFetch(`/api/campaigns/${cid}/research/${projectId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        await refresh();
        flashMessage('项目状态已更新');
      }}
      onClaimOutcome={async (projectId) => {
        if (!workspace.activeCharacter) return;
        await apiFetch(`/api/campaigns/${cid}/research/${projectId}/claim`, {
          method: 'POST',
          body: JSON.stringify({ characterId: workspace.activeCharacter.id }),
        });
        await refresh();
        flashMessage('已领取研究成果');
      }}
    />
  );
}
