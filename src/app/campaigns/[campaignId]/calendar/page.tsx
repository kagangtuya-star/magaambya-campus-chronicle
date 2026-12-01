'use client';

import React from 'react';
import { apiFetch } from '@/lib/api-client';
import { useCampaignWorkspace } from '@/components/layout/CampaignWorkspaceProvider';
import { CalendarChronicleView } from '@/components/calendar/CalendarChronicleView';

export default function CampaignCalendarPage() {
  const { workspace, refresh, flashMessage } = useCampaignWorkspace();
  const cid = workspace.campaign.id;

  return (
    <CalendarChronicleView
      workspace={workspace}
      onActivateWindow={async (windowId) => {
        await apiFetch(`/api/campaigns/${cid}/calendar/${windowId}/activate`, {
          method: 'POST',
        });
        await refresh();
        flashMessage('已切换当前时间窗口');
      }}
      onSplitVacation={async (windowId) => {
        await apiFetch(`/api/campaigns/${cid}/calendar/${windowId}/split`, {
          method: 'POST',
        });
        await refresh();
        flashMessage('假期已拆分为两段（5+5 TU，共享 NPC 交往上限）');
      }}
      onCorrectAction={async (actionId, reason) => {
        await apiFetch(`/api/campaigns/${cid}/actions/${actionId}/correct`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
        await refresh();
        flashMessage('已完成 GM 审计修正');
      }}
    />
  );
}
