'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useCampaignWorkspace } from '@/components/layout/CampaignWorkspaceProvider';
import { CharacterFolioView } from '@/components/chronicle/CharacterFolioView';
import { ModalFolio, WaxSealButton } from '@/components/ui/primitives';

export default function CampaignChroniclePage() {
  const { workspace, refresh, openActionModal, flashMessage } = useCampaignWorkspace();
  const [createCharOpen, setCreateCharOpen] = useState(false);
  const [charName, setCharName] = useState('');
  const [charLevel, setCharLevel] = useState(1);
  const [charClass, setCharClass] = useState('');
  const [charDorm, setCharDorm] = useState(
    workspace.rulePack.dormitoryOptions?.[0]?.key || ''
  );

  const cid = workspace.campaign.id;
  const activeChar = workspace.activeCharacter;

  const handleSpendResource = async (resourceKey: string, amount: number, note?: string) => {
    if (!activeChar) return;
    await apiFetch(`/api/campaigns/${cid}/characters/${activeChar.id}/resources/spend`, {
      method: 'POST',
      body: JSON.stringify({ resourceKey, amount, note }),
    });
    await refresh();
    flashMessage('已扣除每日资源');
  };

  const handleUseAbility = async (abilityKey: string) => {
    if (!activeChar) return;
    await apiFetch(`/api/campaigns/${cid}/abilities/invoke`, {
      method: 'POST',
      body: JSON.stringify({ characterId: activeChar.id, abilityKey }),
    });
    await refresh();
    flashMessage('能力调用已记录');
  };

  const handleToggleDormBonus = async () => {
    if (!activeChar || !workspace.activeWindow) return;
    await apiFetch(`/api/campaigns/${cid}/characters/${activeChar.id}/dorm-bonus`, {
      method: 'POST',
      body: JSON.stringify({ windowId: workspace.activeWindow.id }),
    });
    await refresh();
  };

  const handleQuickCreateChar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!charName.trim()) return;
    await apiFetch(`/api/campaigns/${cid}/characters`, {
      method: 'POST',
      body: JSON.stringify({
        name: charName.trim(),
        level: charLevel,
        ancestryClass: charClass.trim(),
        dormitoryKey: charDorm || null,
      }),
    });
    setCreateCharOpen(false);
    setCharName('');
    setCharClass('');
    await refresh();
    flashMessage('角色档案创建成功');
  };

  return (
    <>
      <CharacterFolioView
        workspace={workspace}
        onSpendResource={handleSpendResource}
        onUseAbility={handleUseAbility}
        onToggleDormBonus={handleToggleDormBonus}
        onOpenActionModal={openActionModal}
        onCreateCharacter={() => setCreateCharOpen(true)}
      />

      <ModalFolio
        open={createCharOpen}
        onClose={() => setCreateCharOpen(false)}
        title="登记学员档案"
        subtitle={workspace.campaign.name}
      >
        <form onSubmit={handleQuickCreateChar} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#4c514a] mb-1">
                角色姓名
              </label>
              <input
                required
                value={charName}
                onChange={(e) => setCharName(e.target.value)}
                placeholder="例如：阿玛拉·日冠"
                data-testid="quick-char-name"
                className="w-full codex-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4c514a] mb-1">
                起始等级
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={charLevel}
                onChange={(e) => setCharLevel(Number(e.target.value))}
                className="w-full codex-input px-3 py-2 text-sm font-mono-stat"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4c514a] mb-1">
              祖源与职业
            </label>
            <input
              value={charClass}
              onChange={(e) => setCharClass(e.target.value)}
              placeholder="例如：姆旺吉人类 · 德鲁伊 / 法师"
              className="w-full codex-input px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4c514a] mb-1">
              学院宿舍侧重
            </label>
            <select
              value={charDorm}
              onChange={(e) => setCharDorm(e.target.value)}
              className="w-full codex-input px-2.5 py-2 text-sm"
            >
              <option value="">暂未选定</option>
              {workspace.rulePack.dormitoryOptions?.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#dfd4c1]">
            <WaxSealButton type="button" variant="ghost" onClick={() => setCreateCharOpen(false)}>
              取消
            </WaxSealButton>
            <WaxSealButton type="submit" variant="seal" data-testid="quick-char-submit">
              创建角色
            </WaxSealButton>
          </div>
        </form>
      </ModalFolio>
    </>
  );
}
