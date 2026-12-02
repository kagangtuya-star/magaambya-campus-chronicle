'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiClientError, logout } from '@/lib/api-client';
import { isBearerMode } from '@/lib/browser-session';
import type { CampaignWorkspaceDTO } from '@/lib/view-models';
import { CampaignShell } from './CampaignShell';
import { ActionDispatchModal } from '@/components/chronicle/ActionDispatchModal';

interface WorkspaceContextValue {
  workspace: CampaignWorkspaceDTO;
  refresh: () => Promise<void>;
  openActionModal: (actionKey?: string, targetId?: string) => void;
  flashMessage: (msg: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useCampaignWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useCampaignWorkspace must be used inside CampaignWorkspaceProvider');
  return ctx;
}

export function CampaignWorkspaceProvider({
  campaignId,
  children,
}: {
  campaignId: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<CampaignWorkspaceDTO | null>(null);
  const [characterId, setCharacterId] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  const [busyDailyPrep, setBusyDailyPrep] = useState(false);

  const [actionModalOpen, setActionModalOpen] = useState(false);
  const [preActionKey, setPreActionKey] = useState<string | undefined>();
  const [preTargetId, setPreTargetId] = useState<string | undefined>();

  const flashMessage = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3200);
  }, []);

  const fetchWorkspace = useCallback(
    async (explicitCharId?: string) => {
      const targetChar = explicitCharId ?? characterId;
      const qs = targetChar ? `?characterId=${encodeURIComponent(targetChar)}` : '';
      try {
        const data = await apiFetch<CampaignWorkspaceDTO>(
          `/api/campaigns/${campaignId}${qs}`
        );
        setWorkspace(data);
        setError('');
        if (data.activeCharacter && data.activeCharacter.id !== characterId) {
          setCharacterId(data.activeCharacter.id);
        }
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setError(err instanceof Error ? err.message : '加载战役失败');
      }
    },
    [campaignId, characterId, router]
  );

  useEffect(() => {
    fetchWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  const handleSelectCharacter = (nextCharId: string) => {
    setCharacterId(nextCharId);
    fetchWorkspace(nextCharId);
  };

  const openActionModal = useCallback((actionKey?: string, targetId?: string) => {
    setPreActionKey(actionKey);
    setPreTargetId(targetId);
    setActionModalOpen(true);
  }, []);

  const handleCommitAction = async (payload: {
    characterId: string;
    timeWindowId: string;
    actionKey: string;
    targetId?: string;
    note: string;
    idempotencyKey: string;
  }) => {
    await apiFetch(`/api/campaigns/${campaignId}/actions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await fetchWorkspace();
    flashMessage('行动已结算并写入纪事');
  };

  const handleTriggerDailyPrep = async () => {
    if (!workspace?.activeCharacter) return;
    setBusyDailyPrep(true);
    try {
      const res = await apiFetch<{ dailyPrepEpoch: number; restored: string[] }>(
        `/api/campaigns/${campaignId}/characters/${workspace.activeCharacter.id}/daily-prep`,
        { method: 'POST' }
      );
      await fetchWorkspace();
      flashMessage(`每日准备完成（第 ${res.dailyPrepEpoch} 日）：已恢复每日资源`);
    } catch (err) {
      flashMessage(err instanceof Error ? err.message : '每日准备失败');
    } finally {
      setBusyDailyPrep(false);
    }
  };

  const handleLogout = async () => {
    try { await logout(); router.replace('/login'); }
    catch (err) {
      if (isBearerMode()) router.replace(`/login?error=${encodeURIComponent('本页会话已清除，服务端注销失败，请重新认证')}`);
      else setError(err instanceof Error ? err.message : '注销失败');
    }
  };

  if (error) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="ak-slab p-6 max-w-md w-full text-center space-y-3">
          <div className="font-display font-bold text-lg text-[#d63a2f]">无法进入战役</div>
          <p className="text-sm text-[#4e5552]">{error}</p>
          <button
            type="button"
            onClick={() => router.push('/')}
            className="text-xs font-bold text-[#0e8a5f] underline cursor-pointer"
          >
            返回战役大厅
          </button>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="min-h-dvh flex items-center justify-center font-mono-stat text-xs font-bold tracking-widest text-[#4e5552]">
        LOADING CHRONICLE...
      </div>
    );
  }

  return (
    <WorkspaceContext.Provider
      value={{
        workspace,
        refresh: () => fetchWorkspace(),
        openActionModal,
        flashMessage,
      }}
    >
      <CampaignShell
        workspace={workspace}
        onSelectCharacter={handleSelectCharacter}
        onOpenActionModal={() => openActionModal()}
        onTriggerDailyPrep={handleTriggerDailyPrep}
        onLogout={handleLogout}
        busyDailyPrep={busyDailyPrep}
      >
        {toast && (
          <div className="fixed bottom-20 lg:bottom-6 right-5 z-40 bg-[#151817] border-l-4 border-[#0e8a5f] text-white px-4 py-2.5 text-xs font-bold shadow-lg animate-fade-up">
            {toast}
          </div>
        )}
        {children}
      </CampaignShell>

      <ActionDispatchModal
        open={actionModalOpen}
        onClose={() => setActionModalOpen(false)}
        workspace={workspace}
        preselectedActionKey={preActionKey}
        preselectedTargetId={preTargetId}
        onCommit={handleCommitAction}
      />
    </WorkspaceContext.Provider>
  );
}
