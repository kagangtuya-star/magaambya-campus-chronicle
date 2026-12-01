'use client';

import React from 'react';
import { apiFetch } from '@/lib/api-client';
import { useCampaignWorkspace } from '@/components/layout/CampaignWorkspaceProvider';
import { TracksBoardView } from '@/components/tracks/TracksBoardView';

export default function CampaignTracksPage() {
  const { workspace, refresh, openActionModal, flashMessage } = useCampaignWorkspace();
  const cid = workspace.campaign.id;

  const handleClaim = async (payload: {
    trackKey: string;
    milestoneKey: string;
    rewardKey: string;
    selectedSlotKey?: string;
    selectedOption?: string;
  }) => {
    if (!workspace.activeCharacter) return;
    await apiFetch(`/api/campaigns/${cid}/rewards/claim`, {
      method: 'POST',
      body: JSON.stringify({
        characterId: workspace.activeCharacter.id,
        ...payload,
      }),
    });
    await refresh();
    flashMessage('节点奖励状态已更新');
  };

  return (
    <TracksBoardView
      workspace={workspace}
      onClaimMilestone={handleClaim}
      onOpenActionModal={openActionModal}
    />
  );
}
