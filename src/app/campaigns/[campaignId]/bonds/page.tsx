'use client';

import React from 'react';
import { apiFetch } from '@/lib/api-client';
import { useCampaignWorkspace } from '@/components/layout/CampaignWorkspaceProvider';
import { NpcBondsView } from '@/components/bonds/NpcBondsView';

export default function CampaignBondsPage() {
  const { workspace, refresh, openActionModal, flashMessage } = useCampaignWorkspace();
  const cid = workspace.campaign.id;
  const activeChar = workspace.activeCharacter;

  return (
    <NpcBondsView
      workspace={workspace}
      onOpenActionModal={openActionModal}
      onToggleStoryEvent={async (npcId, eventKey, completed) => {
        if (!activeChar) return;
        await apiFetch(`/api/campaigns/${cid}/npcs/${npcId}/events`, {
          method: 'POST',
          body: JSON.stringify({ characterId: activeChar.id, eventKey, completed }),
        });
        await refresh();
      }}
      onClaimNpcMilestone={async (npcId, milestoneKey, rewardKey, option) => {
        if (!activeChar) return;
        await apiFetch(`/api/campaigns/${cid}/rewards/claim`, {
          method: 'POST',
          body: JSON.stringify({
            characterId: activeChar.id,
            trackKey: `npc:${npcId}`,
            milestoneKey,
            rewardKey,
            selectedOption: option,
          }),
        });
        await refresh();
        flashMessage('NPC 羁绊节点已解锁');
      }}
      onInvokeCoop={async (npcId, abilityKey, useEnhanced) => {
        if (!activeChar) return;
        await apiFetch(`/api/campaigns/${cid}/abilities/invoke`, {
          method: 'POST',
          body: JSON.stringify({
            characterId: activeChar.id,
            npcId,
            abilityKey,
            useEnhanced,
          }),
        });
        await refresh();
      }}
      onRecordGift={async (npcId) => {
        if (!activeChar) return;
        await apiFetch(`/api/campaigns/${cid}/npcs/${npcId}/gift`, {
          method: 'POST',
          body: JSON.stringify({ characterId: activeChar.id }),
        });
        await refresh();
      }}
    />
  );
}
