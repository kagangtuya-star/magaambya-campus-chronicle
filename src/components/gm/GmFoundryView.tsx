'use client';

import React, { useState } from 'react';
import {
  Check,
  Compass,
  Download,
  FileJson,
  HeartHandshake,
  History,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AbilityDef,
  MigrationImpactReport,
  RulePackConfig,
  TrackDef,
} from '@/engine/types';
import type { AuditLogDTO, CampaignWorkspaceDTO } from '@/lib/view-models';
import { WaxSealButton } from '@/components/ui/primitives';
import { ConditionBuilder } from '@/components/ui/ConditionBuilder';
import { NpcEditor } from './NpcEditor';
import type { CreateNpcInput, UpdateNpcInput, NpcUpdatePreview } from '@/lib/npc-input';

type GmTab = 'campaign' | 'tracks' | 'npcs' | 'abilities' | 'approvals' | 'rulepack';

export function GmFoundryView({
  workspace,
  auditLogs,
  onSaveRulePack,
  onPreviewUpgrade,
  onApplyUpgrade,
  onCreateCharacter,
  onUpdateCharacter,
  onCreateNpc,
  onUpdateNpc,
  onPreviewNpcUpdate,
  onDeleteNpc,
  onApproveGrant,
  onRejectGrant,
  onUpdateCampaign,
  onAddMember,
  onUploadFile,
  onAdjustProgress,
}: {
  workspace: CampaignWorkspaceDTO;
  auditLogs: AuditLogDTO[];
  onSaveRulePack: (pack: RulePackConfig, summary: string) => Promise<void>;
  onPreviewUpgrade: (pack: RulePackConfig) => Promise<MigrationImpactReport>;
  onApplyUpgrade: (pack: RulePackConfig) => Promise<void>;
  onCreateCharacter: (payload: {
    name: string;
    level: number;
    ancestryClass: string;
    dormitoryKey?: string;
    ownerUserId?: string;
    title?: string;
  }) => Promise<void>;
  onUpdateCharacter: (charId: string, payload: Record<string, unknown>) => Promise<void>;
  onCreateNpc: (payload: CreateNpcInput) => Promise<void>;
  onUpdateNpc: (npcId: string, payload: Record<string, unknown>) => Promise<void>;
  onPreviewNpcUpdate: (npcId: string, payload: UpdateNpcInput) => Promise<NpcUpdatePreview>;
  onDeleteNpc: (npcId: string) => Promise<void>;
  onApproveGrant: (grantId: string) => Promise<void>;
  onRejectGrant: (grantId: string, reason: string) => Promise<void>;
  onUpdateCampaign: (payload: Record<string, unknown>) => Promise<void>;
  onAddMember: (username: string, role: 'gm' | 'player') => Promise<void>;
  onUploadFile: (file: File) => Promise<string>;
  onAdjustProgress: (payload: {
    characterId: string;
    trackKey: string;
    delta: number;
    reason: string;
  }) => Promise<void>;
}) {
  const { campaign, rulePack, characters, members, npcs, pendingApprovals } = workspace;
  const [tab, setTab] = useState<GmTab>('campaign');
  const [toast, setToast] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const [campName, setCampName] = useState(campaign.name);
  const [campStage, setCampStage] = useState(campaign.currentStage);
  const [memberUsername, setMemberUsername] = useState('');
  const [memberRole, setMemberRole] = useState<'gm' | 'player'>('player');

  const [charName, setCharName] = useState('');
  const [charLevel, setCharLevel] = useState(1);
  const [charClass, setCharClass] = useState('');
  const [charDorm, setCharDorm] = useState(rulePack.dormitoryOptions?.[0]?.key || '');
  const [charOwner, setCharOwner] = useState(members[0]?.userId || '');

  const [adjCharId, setAdjCharId] = useState(characters[0]?.id || '');
  const [adjTrackKey, setAdjTrackKey] = useState(rulePack.tracks[0]?.key || '');
  const [adjDelta, setAdjDelta] = useState(3);
  const [adjReason, setAdjReason] = useState('');

  const [draftPack, setDraftPack] = useState<RulePackConfig>(rulePack);
  const [selectedTrackKey, setSelectedTrackKey] = useState(
    rulePack.tracks.find((t) => !t.isTemplate)?.key || rulePack.tracks[0]?.key || ''
  );
  const [selectedAbilityKey, setSelectedAbilityKey] = useState(
    rulePack.abilities[0]?.key || ''
  );

  const [npcName, setNpcName] = useState('');
  const [npcTitle, setNpcTitle] = useState('');
  const [npcOrg, setNpcOrg] = useState('');
  const [npcTheme, setNpcTheme] = useState(rulePack.npcTemplates[0]?.key || 'coop_theme_a');
  const [npcLore, setNpcLore] = useState('');
  const [npcBio, setNpcBio] = useState('');
  const [npcTags, setNpcTags] = useState('');
  const [npcAvatarUrl, setNpcAvatarUrl] = useState('');
  const [editingNpcId, setEditingNpcId] = useState<string | null>(null);
  const editingNpc = npcs.find((n) => n.id === editingNpcId);

  const [importJson, setImportJson] = useState('');
  const [impactReport, setImpactReport] = useState<MigrationImpactReport | null>(null);
  const [parsedImportPack, setParsedImportPack] = useState<RulePackConfig | null>(null);

  React.useEffect(() => {
    setDraftPack(rulePack);
  }, [rulePack]);

  const run = async (fn: () => Promise<void>, okMsg: string) => {
    setBusy(true);
    setToast('');
    try {
      await fn();
      setToast(okMsg);
    } catch (err) {
      setToast(`错误：${err instanceof Error ? err.message : '操作失败'}`);
    } finally {
      setBusy(false);
    }
  };

  const selectedTrack = draftPack.tracks.find((t) => t.key === selectedTrackKey);
  const selectedAbility = draftPack.abilities.find((a) => a.key === selectedAbilityKey);

  const updateSelectedTrack = (updater: (t: TrackDef) => TrackDef) => {
    setDraftPack((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.key === selectedTrackKey ? updater(t) : t)),
    }));
  };

  const addNewTrack = () => {
    const key = `custom_track_${Date.now().toString(36)}`;
    const newTrack: TrackDef = {
      key,
      name: '新自定义轨道',
      category: draftPack.trackCategories[0]?.key || 'extracurricular',
      description: '由 GM 自定义的成长轨道。',
      accentColor: '#0e8a5f',
      maxProgress: 60,
      milestoneCap: 60,
      sortOrder: draftPack.tracks.length + 1,
      milestones: [
        {
          key: `${key}_m1`,
          title: '节点 I',
          threshold: 12,
          order: 1,
          minLevel: 1,
          description: '达到 12 点解锁。',
          rewards: [
            {
              key: `${key}_m1_r`,
              name: '自定义节点奖励',
              description: 'GM 登记的节点奖励',
              effects: [
                {
                  type: 'MANUAL_SETTLEMENT',
                  title: '自定义奖励',
                  instructions: '由 GM 结算该节点奖励。',
                },
              ],
            },
          ],
        },
      ],
    };
    setDraftPack((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
    setSelectedTrackKey(key);
  };

  const addNewAbility = () => {
    const key = `custom_ab_${Date.now().toString(36)}`;
    const newAb: AbilityDef = {
      key,
      name: '新自定义能力',
      category: 'custom',
      tier: 'feature',
      actionCost: '1 动作',
      description: '由 GM 自定义的校园能力。',
      dailyLimit: 1,
      tags: ['自定义'],
    };
    setDraftPack((prev) => ({ ...prev, abilities: [...prev.abilities, newAb] }));
    setSelectedAbilityKey(key);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(rulePack, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rulePack.id}-v${rulePack.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<{
    id: GmTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'campaign', label: '战役与角色', icon: Users },
    { id: 'tracks', label: '轨道编辑器', icon: Compass },
    { id: 'npcs', label: 'NPC 工坊', icon: HeartHandshake },
    { id: 'abilities', label: '能力与行动', icon: Zap },
    { id: 'approvals', label: '审批与审计', icon: ShieldCheck, badge: pendingApprovals.length },
    { id: 'rulepack', label: '规则包升级', icon: FileJson },
  ];

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Matte-Black Top Tab Header (Image 4 Style) */}
      <div className="ak-slab overflow-hidden">
        <div className="bg-[#151817] text-white px-4 sm:px-5 pt-3 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex items-end gap-4 flex-wrap">
            <div className="bg-white text-[#141716] px-4 py-2 font-display text-lg sm:text-xl font-black">
              <h1>GM 规则与战役工坊</h1>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    data-testid={`gm-tab-${t.id}`}
                    className={cn(
                      'px-3 py-2 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5',
                      active
                        ? 'bg-[#eef0ec] text-[#141716]'
                        : 'text-[#a4ada7] hover:text-white'
                    )}
                  >
                    <Icon className={cn('w-3.5 h-3.5', active ? 'text-[#0e8a5f]' : '')} />
                    <span>{t.label}</span>
                    {t.badge ? (
                      <span className="font-mono-stat px-1.5 py-0.2 bg-[#d63a2f] text-white text-[10px]">
                        {t.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pb-2.5 font-mono-stat text-[11px] text-[#42c997] shrink-0">
            {rulePack.id} · v{rulePack.version}
          </div>
        </div>
      </div>

      {toast && (
        <div
          className={cn(
            'px-4 py-2.5 text-xs font-bold border-l-4 border-y border-r',
            toast.startsWith('错误')
              ? 'bg-[#fceae8] border-[#d63a2f] text-[#ad2920]'
              : 'bg-[#e4f4ee] border-[#0e8a5f] text-[#096746]'
          )}
        >
          {toast}
        </div>
      )}

      {/* TAB 1: Campaign, Members & Characters */}
      {tab === 'campaign' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="ak-slab p-5 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#141716]">
              战役阶段与基础配置
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#4e5552] mb-1">战役名称</label>
                <input
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  className="w-full ak-input px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#4e5552] mb-1">当前冒险卷数</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={campStage}
                  onChange={(e) => setCampStage(Number(e.target.value))}
                  className="w-full ak-input px-3 py-1.5 text-sm font-mono-stat"
                />
              </div>
            </div>
            <WaxSealButton
              variant="obsidian"
              size="sm"
              disabled={busy}
              onClick={() =>
                run(
                  () => onUpdateCampaign({ name: campName, currentStage: campStage }),
                  '战役配置已保存'
                )
              }
            >
              <Save className="w-3.5 h-3.5 text-[#42c997]" /> 保存战役设置
            </WaxSealButton>

            <div className="pt-4 border-t border-[#d4d9d2] space-y-3">
              <h3 className="font-display font-bold text-sm text-[#141716]">
                成员管理（{members.length}）
              </h3>
              <div className="divide-y divide-[#dde2dc] border border-[#d4d9d2]">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between text-xs bg-white px-3 py-2"
                  >
                    <span className="text-[#141716]">
                      <strong>{m.displayName}</strong>{' '}
                      <span className="text-[#7c8480]">@{m.username}</span>
                    </span>
                    <span className="font-mono-stat uppercase font-bold px-2 py-0.5 bg-[#151817] text-white">
                      {m.role}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={memberUsername}
                  onChange={(e) => setMemberUsername(e.target.value)}
                  placeholder="输入已登录用户的 username"
                  className="flex-1 ak-input px-2.5 py-1.5 text-xs"
                />
                <select
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as 'gm' | 'player')}
                  className="ak-input px-2 py-1.5 text-xs"
                >
                  <option value="player">玩家</option>
                  <option value="gm">GM</option>
                </select>
                <WaxSealButton
                  variant="ghost"
                  size="sm"
                  disabled={busy || !memberUsername.trim()}
                  onClick={() =>
                    run(async () => {
                      await onAddMember(memberUsername.trim(), memberRole);
                      setMemberUsername('');
                    }, '已添加成员')
                  }
                >
                  添加
                </WaxSealButton>
              </div>
            </div>
          </section>

          <section className="ak-slab p-5 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#141716]">
              角色创建与等级管理
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                value={charName}
                onChange={(e) => setCharName(e.target.value)}
                placeholder="角色姓名"
                className="ak-input px-3 py-1.5 text-sm"
              />
              <input
                type="number"
                min={1}
                max={20}
                value={charLevel}
                onChange={(e) => setCharLevel(Number(e.target.value))}
                placeholder="等级"
                className="ak-input px-3 py-1.5 text-sm font-mono-stat"
              />
              <input
                value={charClass}
                onChange={(e) => setCharClass(e.target.value)}
                placeholder="祖源与职业（如：精灵 法师）"
                className="ak-input px-3 py-1.5 text-sm"
              />
              <select
                value={charDorm}
                onChange={(e) => setCharDorm(e.target.value)}
                className="ak-input px-2.5 py-1.5 text-sm"
              >
                <option value="">暂未选定宿舍</option>
                {rulePack.dormitoryOptions?.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={charOwner}
                onChange={(e) => setCharOwner(e.target.value)}
                className="ak-input px-2.5 py-1.5 text-sm sm:col-span-2"
              >
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    归属玩家：{m.displayName} (@{m.username})
                  </option>
                ))}
              </select>
            </div>
            <WaxSealButton
              variant="seal"
              size="sm"
              disabled={busy || !charName.trim()}
              onClick={() =>
                run(async () => {
                  await onCreateCharacter({
                    name: charName.trim(),
                    level: charLevel,
                    ancestryClass: charClass.trim(),
                    dormitoryKey: charDorm || undefined,
                    ownerUserId: charOwner || undefined,
                  });
                  setCharName('');
                  setCharClass('');
                }, '已创建角色档案')
              }
            >
              <Plus className="w-3.5 h-3.5" /> 创建角色
            </WaxSealButton>

            <div className="pt-3 border-t border-[#d4d9d2] divide-y divide-[#dde2dc] border border-[#d4d9d2]">
              {characters.map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-center justify-between gap-2 bg-white px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-[#141716]">{ch.name}</span>
                    <span className="font-mono-stat font-bold text-[#0e8a5f] ml-2">
                      LV.{ch.level}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      run(
                        () => onUpdateCharacter(ch.id, { level: ch.level + 1 }),
                        `${ch.name} 升至 Lv.${ch.level + 1}`
                      )
                    }
                    className="px-2.5 py-1 bg-[#151817] hover:bg-[#0e8a5f] text-white font-bold cursor-pointer transition-colors"
                  >
                    +1 级
                  </button>
                </div>
              ))}
            </div>

            {characters.length > 0 && (
              <div className="pt-3 border-t border-[#d4d9d2] space-y-2.5">
                <h3 className="font-display font-bold text-sm text-[#141716]">
                  GM 审计进度调整
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={adjCharId}
                    onChange={(e) => setAdjCharId(e.target.value)}
                    className="ak-input px-2 py-1.5 text-xs"
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={adjTrackKey}
                    onChange={(e) => setAdjTrackKey(e.target.value)}
                    className="ak-input px-2 py-1.5 text-xs"
                  >
                    {rulePack.tracks
                      .filter((t) => !t.isTemplate)
                      .map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="number"
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(Number(e.target.value))}
                    className="ak-input px-2 py-1.5 text-xs font-mono-stat"
                  />
                  <input
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="调整原因（必填）"
                    className="ak-input px-2 py-1.5 text-xs"
                  />
                </div>
                <WaxSealButton
                  variant="ghost"
                  size="sm"
                  disabled={busy || !adjReason.trim()}
                  onClick={() =>
                    run(async () => {
                      await onAdjustProgress({
                        characterId: adjCharId || characters[0].id,
                        trackKey: adjTrackKey,
                        delta: adjDelta,
                        reason: adjReason.trim(),
                      });
                      setAdjReason('');
                    }, '已完成审计进度调整')
                  }
                >
                  应用审计调整
                </WaxSealButton>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Track & Milestone Builder */}
      {tab === 'tracks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-4 ak-slab overflow-hidden">
            <div className="px-4 py-3 bg-[#151817] text-white flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">成长轨道列表</h2>
              <WaxSealButton
                variant="canopy"
                size="sm"
                onClick={addNewTrack}
                data-testid="gm-add-track-btn"
              >
                <Plus className="w-3.5 h-3.5" /> 新增轨道
              </WaxSealButton>
            </div>
            <div className="divide-y divide-[#dde2dc] max-h-[540px] overflow-y-auto bg-white">
              {draftPack.tracks.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelectedTrackKey(t.key)}
                  className={cn(
                    'w-full text-left px-4 py-2.5 text-xs transition-colors cursor-pointer flex items-center justify-between',
                    t.key === selectedTrackKey
                      ? 'bg-[#151817] text-white font-bold border-l-4 border-l-[#0e8a5f]'
                      : 'bg-white text-[#141716] hover:bg-[#f5f6f3]'
                  )}
                >
                  <span className="truncate">{t.name}</span>
                  <span
                    className={cn(
                      'font-mono-stat',
                      t.key === selectedTrackKey ? 'text-[#42c997]' : 'text-[#7c8480]'
                    )}
                  >
                    {t.milestones.length} 节点
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="lg:col-span-8 ak-slab p-5 space-y-4">
            {selectedTrack ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#d4d9d2]">
                  <div>
                    <h2 className="font-display font-bold text-lg text-[#141716]">
                      编辑轨道：{selectedTrack.name}
                    </h2>
                    <div className="font-mono-stat text-[11px] text-[#1d5ca8]">
                      KEY: {selectedTrack.key}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <WaxSealButton
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setDraftPack((prev) => ({
                          ...prev,
                          tracks: prev.tracks.filter((t) => t.key !== selectedTrack.key),
                        }));
                        setSelectedTrackKey(draftPack.tracks[0]?.key || '');
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" /> 删除
                    </WaxSealButton>
                    <WaxSealButton
                      variant="seal"
                      size="sm"
                      disabled={busy}
                      data-testid="gm-save-tracks-btn"
                      onClick={() =>
                        run(
                          () =>
                            onSaveRulePack(draftPack, `更新成长轨道 ${selectedTrack.name}`),
                          '轨道规则已保存至战役配置'
                        )
                      }
                    >
                      <Save className="w-3.5 h-3.5" /> 保存规则变更
                    </WaxSealButton>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#4e5552] mb-1">轨道名称</label>
                    <input
                      value={selectedTrack.name}
                      onChange={(e) =>
                        updateSelectedTrack((t) => ({ ...t, name: e.target.value }))
                      }
                      className="w-full ak-input px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#4e5552] mb-1">轨道分类</label>
                    <select
                      value={selectedTrack.category}
                      onChange={(e) =>
                        updateSelectedTrack((t) => ({ ...t, category: e.target.value }))
                      }
                      className="w-full ak-input px-2.5 py-1.5 text-sm"
                    >
                      {draftPack.trackCategories.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#4e5552] mb-1">
                      进度上限（留空不限）
                    </label>
                    <input
                      type="number"
                      value={selectedTrack.maxProgress ?? ''}
                      onChange={(e) =>
                        updateSelectedTrack((t) => ({
                          ...t,
                          maxProgress: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                      className="w-full ak-input px-2.5 py-1.5 text-sm font-mono-stat"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4e5552] mb-1">轨道描述</label>
                  <input
                    value={selectedTrack.description}
                    onChange={(e) =>
                      updateSelectedTrack((t) => ({ ...t, description: e.target.value }))
                    }
                    className="w-full ak-input px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-stat text-xs font-bold text-[#141716]">
                      MILESTONES // 成长节点（{selectedTrack.milestones.length}）
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedTrack((t) => {
                          const nextOrd = t.milestones.length + 1;
                          const mk = `${t.key}_m${Date.now().toString(36)}`;
                          return {
                            ...t,
                            milestones: [
                              ...t.milestones,
                              {
                                key: mk,
                                title: `节点 ${nextOrd}`,
                                threshold: nextOrd * 12,
                                order: nextOrd,
                                minLevel: 1,
                                description: '达到阈值后解锁此节点奖励。',
                                rewards: [
                                  {
                                    key: `${mk}_r`,
                                    name: `节点 ${nextOrd} 奖励`,
                                    description: '自定义节点奖励',
                                    effects: [
                                      {
                                        type: 'MANUAL_SETTLEMENT',
                                        title: `节点 ${nextOrd} 奖励`,
                                        instructions: '由 GM 结算。',
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          };
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0e8a5f] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> 添加节点
                    </button>
                  </div>

                  {selectedTrack.milestones.map((ms, idx) => (
                    <div
                      key={ms.key}
                      className="p-3.5 bg-[#f5f6f3] border border-[#d4d9d2] space-y-2.5"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <input
                          value={ms.title}
                          onChange={(e) =>
                            updateSelectedTrack((t) => ({
                              ...t,
                              milestones: t.milestones.map((m, i) =>
                                i === idx ? { ...m, title: e.target.value } : m
                              ),
                            }))
                          }
                          placeholder="节点名称"
                          className="ak-input px-2 py-1 text-xs col-span-2"
                        />
                        <input
                          type="number"
                          value={ms.threshold}
                          onChange={(e) =>
                            updateSelectedTrack((t) => ({
                              ...t,
                              milestones: t.milestones.map((m, i) =>
                                i === idx ? { ...m, threshold: Number(e.target.value) } : m
                              ),
                            }))
                          }
                          placeholder="门槛"
                          className="ak-input px-2 py-1 text-xs font-mono-stat"
                        />
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            value={ms.minLevel ?? 1}
                            onChange={(e) =>
                              updateSelectedTrack((t) => ({
                                ...t,
                                milestones: t.milestones.map((m, i) =>
                                  i === idx ? { ...m, minLevel: Number(e.target.value) } : m
                                ),
                              }))
                            }
                            placeholder="最低等级"
                            className="w-full ak-input px-2 py-1 text-xs font-mono-stat"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedTrack((t) => ({
                                ...t,
                                milestones: t.milestones.filter((_, i) => i !== idx),
                              }))
                            }
                            className="p-1 text-[#d63a2f] hover:bg-[#fceae8] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        value={ms.description}
                        onChange={(e) =>
                          updateSelectedTrack((t) => ({
                            ...t,
                            milestones: t.milestones.map((m, i) =>
                              i === idx ? { ...m, description: e.target.value } : m
                            ),
                          }))
                        }
                        placeholder="节点效果说明"
                        className="w-full ak-input px-2 py-1 text-xs"
                      />
                      <ConditionBuilder
                        value={ms.condition}
                        onChange={(cond) =>
                          updateSelectedTrack((t) => ({
                            ...t,
                            milestones: t.milestones.map((m, i) =>
                              i === idx ? { ...m, condition: cond } : m
                            ),
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-xs text-[#7c8480]">请选择一条轨道进行编辑。</div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: NPC Foundry */}
      {editingNpc && <div hidden={tab !== 'npcs'}>
        <NpcEditor key={editingNpc.id} npc={editingNpc} rulePack={rulePack}
          onSave={(payload) => onUpdateNpc(editingNpc.id, payload)}
          onPreview={(payload) => onPreviewNpcUpdate(editingNpc.id, payload)}
          onClose={() => setEditingNpcId(null)} onUploadFile={onUploadFile} />
      </div>}
      {tab === 'npcs' && !editingNpc && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-5 ak-slab p-5 space-y-3.5">
            <h2 className="font-display font-bold text-lg text-[#141716]">创建校园 NPC</h2>
            <div className="space-y-2.5">
              <input
                value={npcName}
                onChange={(e) => setNpcName(e.target.value)}
                placeholder="NPC 姓名"
                data-testid="gm-npc-name-input"
                className="w-full ak-input px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={npcTitle}
                  onChange={(e) => setNpcTitle(e.target.value)}
                  placeholder="身份/头衔（如：雨林抄写员）"
                  className="ak-input px-2.5 py-1.5 text-xs"
                />
                <input
                  value={npcOrg}
                  onChange={(e) => setNpcOrg(e.target.value)}
                  placeholder="所属组织/学社"
                  className="ak-input px-2.5 py-1.5 text-xs"
                />
              </div>
              <label className="block text-xs font-bold text-[#6d7571]">初始预设</label>
              <select
                value={npcTheme}
                aria-label="初始预设"
                onChange={(e) => setNpcTheme(e.target.value)}
                className="w-full ak-input px-2.5 py-2 text-xs"
              >
                <option value="">空白自定义</option>
                {rulePack.npcTemplates.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {tpl.name}
                  </option>
                ))}
              </select>
              <input
                value={npcLore}
                onChange={(e) => setNpcLore(e.target.value)}
                placeholder="主题 Lore（如：雨林草药 Lore）"
                className="w-full ak-input px-2.5 py-1.5 text-xs"
              />
              <input
                value={npcTags}
                onChange={(e) => setNpcTags(e.target.value)}
                placeholder="标签（逗号分隔，如：同学, 炼金, 翡翠枝）"
                className="w-full ak-input px-2.5 py-1.5 text-xs"
              />
              <textarea
                rows={2}
                value={npcBio}
                onChange={(e) => setNpcBio(e.target.value)}
                placeholder="人物简介与偏好话题"
                className="w-full ak-input px-2.5 py-1.5 text-xs"
              />
              <div>
                <label className="block text-[11px] font-bold text-[#6d7571] mb-1">
                  上传头像或立绘（可选）
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const url = await onUploadFile(f);
                    setNpcAvatarUrl(url);
                  }}
                  className="text-xs text-[#4e5552]"
                />
                {npcAvatarUrl && (
                  <div className="text-[11px] text-[#0e8a5f] mt-1">
                    已上传：{npcAvatarUrl}
                  </div>
                )}
              </div>
              <WaxSealButton
                variant="seal"
                size="md"
                className="w-full"
                disabled={busy || !npcName.trim()}
                data-testid="gm-create-npc-btn"
                onClick={() =>
                  run(async () => {
                    await onCreateNpc({
                      name: npcName.trim(),
                      title: npcTitle.trim(),
                      organization: npcOrg.trim(),
                      themeKey: npcTheme || null,
                      loreTopic: npcLore.trim(),
                      bio: npcBio.trim(),
                      avatarUrl: npcAvatarUrl || undefined,
                      portraitUrl: npcAvatarUrl || undefined,
                      tags: npcTags
                        .split(/[,，]/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    });
                    setNpcName('');
                    setNpcTitle('');
                    setNpcOrg('');
                    setNpcLore('');
                    setNpcBio('');
                    setNpcTags('');
                    setNpcAvatarUrl('');
                  }, '已创建 NPC 并生成独立关系轨道')
                }
              >
                <Plus className="w-3.5 h-3.5" /> 创建 NPC
              </WaxSealButton>
            </div>
          </section>

          <section className="lg:col-span-7 ak-slab overflow-hidden">
            <div className="px-5 py-3 bg-[#151817] text-white">
              <h2 className="font-display font-bold text-base">
                战役 NPC 列表（{npcs.length}）
              </h2>
            </div>
            {npcs.length === 0 ? (
              <div className="text-xs text-[#7c8480] py-10 text-center bg-white">
                尚未创建任何 NPC。
              </div>
            ) : (
              <div className="divide-y divide-[#dde2dc] bg-white">
                {npcs.map((n) => (
                  <div
                    key={n.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-sm text-[#141716]">{n.name}</div>
                      <div className="text-[#6d7571]">
                        {n.title || '无头衔'} · {n.loreTopic || '未设主题 Lore'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" data-testid={`gm-edit-npc-${n.id}`}
                        onClick={() => setEditingNpcId(n.id)}
                        className="px-2.5 py-1 border border-[#151817] bg-[#151817] text-white font-bold cursor-pointer">
                        编辑轨道与能力
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          run(
                            () => onUpdateNpc(n.id, { contactable: !n.contactable }),
                            `已切换 ${n.name} 联络状态`
                          )
                        }
                        className={cn(
                          'px-2.5 py-1 border font-bold cursor-pointer',
                          n.contactable
                            ? 'bg-[#e4f4ee] border-[#0e8a5f] text-[#096746]'
                            : 'bg-[#fceae8] border-[#d63a2f] text-[#ad2920]'
                        )}
                      >
                        {n.contactable ? '可联络' : '不可联络'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          run(
                            () => onUpdateNpc(n.id, { visible: !n.visible }),
                            `已切换 ${n.name} 可见性`
                          )
                        }
                        className="px-2.5 py-1 border border-[#d4d9d2] bg-[#f5f6f3] text-[#141716] font-semibold cursor-pointer"
                      >
                        {n.visible ? '玩家可见' : 'GM 隐藏'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          run(() => onDeleteNpc(n.id), `已移除 NPC ${n.name}`)
                        }
                        className="p-1.5 text-[#d63a2f] hover:bg-[#fceae8] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Abilities Editor */}
      {tab === 'abilities' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-4 ak-slab overflow-hidden">
            <div className="px-4 py-3 bg-[#151817] text-white flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">
                能力定义（{draftPack.abilities.length}）
              </h2>
              <WaxSealButton variant="canopy" size="sm" onClick={addNewAbility}>
                <Plus className="w-3.5 h-3.5" /> 新增能力
              </WaxSealButton>
            </div>
            <div className="divide-y divide-[#dde2dc] max-h-[500px] overflow-y-auto bg-white">
              {draftPack.abilities.map((ab) => (
                <button
                  key={ab.key}
                  type="button"
                  onClick={() => setSelectedAbilityKey(ab.key)}
                  className={cn(
                    'w-full text-left px-4 py-2.5 text-xs cursor-pointer flex items-center justify-between',
                    ab.key === selectedAbilityKey
                      ? 'bg-[#151817] text-white font-bold border-l-4 border-l-[#0e8a5f]'
                      : 'bg-white text-[#141716] hover:bg-[#f5f6f3]'
                  )}
                >
                  <span className="truncate">{ab.name}</span>
                  <span className="font-mono-stat opacity-70">{ab.category}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="lg:col-span-8 ak-slab p-5 space-y-4">
            {selectedAbility ? (
              <>
                <div className="flex items-center justify-between pb-3 border-b border-[#d4d9d2]">
                  <h2 className="font-display font-bold text-lg text-[#141716]">
                    编辑能力：{selectedAbility.name}
                  </h2>
                  <WaxSealButton
                    variant="seal"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      run(
                        () =>
                          onSaveRulePack(draftPack, `更新能力定义 ${selectedAbility.name}`),
                        '能力配置已保存'
                      )
                    }
                  >
                    <Save className="w-3.5 h-3.5" /> 保存能力变更
                  </WaxSealButton>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    value={selectedAbility.name}
                    onChange={(e) =>
                      setDraftPack((p) => ({
                        ...p,
                        abilities: p.abilities.map((a) =>
                          a.key === selectedAbility.key ? { ...a, name: e.target.value } : a
                        ),
                      }))
                    }
                    placeholder="能力名称"
                    className="ak-input px-2.5 py-1.5 text-sm"
                  />
                  <input
                    value={selectedAbility.actionCost || ''}
                    onChange={(e) =>
                      setDraftPack((p) => ({
                        ...p,
                        abilities: p.abilities.map((a) =>
                          a.key === selectedAbility.key
                            ? { ...a, actionCost: e.target.value }
                            : a
                        ),
                      }))
                    }
                    placeholder="动作消耗（如：1 动作 / 反应）"
                    className="ak-input px-2.5 py-1.5 text-sm"
                  />
                </div>

                <textarea
                  rows={3}
                  value={selectedAbility.description}
                  onChange={(e) =>
                    setDraftPack((p) => ({
                      ...p,
                      abilities: p.abilities.map((a) =>
                        a.key === selectedAbility.key
                          ? { ...a, description: e.target.value }
                          : a
                      ),
                    }))
                  }
                  className="w-full ak-input px-2.5 py-2 text-sm"
                />

                <ConditionBuilder
                  value={selectedAbility.condition}
                  onChange={(cond) =>
                    setDraftPack((p) => ({
                      ...p,
                      abilities: p.abilities.map((a) =>
                        a.key === selectedAbility.key ? { ...a, condition: cond } : a
                      ),
                    }))
                  }
                />
              </>
            ) : null}
          </section>
        </div>
      )}

      {/* TAB 5: Approvals & Audit Log */}
      {tab === 'approvals' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="ak-slab overflow-hidden">
            <div className="px-5 py-3 bg-[#151817] text-white">
              <h2 className="font-display font-bold text-base flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#d63a2f]" />
                待处理奖励审批（{pendingApprovals.length}）
              </h2>
            </div>
            {pendingApprovals.length === 0 ? (
              <div className="text-xs text-[#7c8480] py-8 text-center bg-white">
                暂无待审批的晋升或奖励请求。
              </div>
            ) : (
              <div className="divide-y divide-[#dde2dc] bg-white">
                {pendingApprovals.map((g) => (
                  <div
                    key={g.id}
                    className="p-4 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#141716]">{g.rewardName}</div>
                      <div className="text-[#6d7571]">
                        轨道 {g.trackKey} · 节点 {g.milestoneKey}
                        {g.selectedOption ? ` · 选择：${g.selectedOption}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <WaxSealButton
                        variant="canopy"
                        size="sm"
                        disabled={busy}
                        onClick={() => run(() => onApproveGrant(g.id), '已批准该奖励')}
                      >
                        <Check className="w-3.5 h-3.5" /> 批准
                      </WaxSealButton>
                      <WaxSealButton
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          run(() => onRejectGrant(g.id, 'GM 驳回'), '已驳回请求')
                        }
                      >
                        <X className="w-3.5 h-3.5" /> 驳回
                      </WaxSealButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="ak-slab overflow-hidden">
            <div className="px-5 py-3 bg-[#151817] text-white">
              <h2 className="font-display font-bold text-base flex items-center gap-2">
                <History className="w-4 h-4 text-[#42c997]" />
                战役审计日志
              </h2>
            </div>
            <div className="divide-y divide-[#dde2dc] max-h-96 overflow-y-auto bg-white">
              {auditLogs.map((log) => (
                <div key={log.id} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#141716]">{log.summary}</span>
                    <span className="font-mono-stat text-[10px] font-bold text-[#1d5ca8]">
                      {log.action}
                    </span>
                  </div>
                  <div className="font-mono-stat text-[11px] text-[#7c8480] mt-0.5">
                    {log.actorName} · {new Date(log.createdAt).toLocaleString('zh-CN')}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: RulePack Import / Export / Migration */}
      {tab === 'rulepack' && (
        <section className="ak-slab p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg text-[#141716]">
                规则包导入、导出与版本迁移预览
              </h2>
              <div className="text-xs text-[#6d7571]">
                当前版本：{rulePack.id} v{rulePack.version}（升级不会静默覆写或删除已有角色的历史奖励快照）
              </div>
            </div>
            <WaxSealButton variant="ghost" size="sm" onClick={handleExportJson}>
              <Download className="w-3.5 h-3.5 text-[#0e8a5f]" /> 导出当前规则包 JSON
            </WaxSealButton>
          </div>

          <textarea
            rows={10}
            value={importJson}
            onChange={(e) => {
              setImportJson(e.target.value);
              setImpactReport(null);
            }}
            placeholder="在此粘贴新版本 RulePack JSON 以校验 Schema、查看差异并预览对现有角色的影响..."
            className="w-full font-mono-stat text-xs ak-input p-3"
          />

          <div className="flex flex-wrap items-center gap-2">
            <WaxSealButton
              variant="obsidian"
              size="sm"
              disabled={busy || !importJson.trim()}
              onClick={() =>
                run(async () => {
                  const parsed = JSON.parse(importJson) as RulePackConfig;
                  const report = await onPreviewUpgrade(parsed);
                  setParsedImportPack(parsed);
                  setImpactReport(report);
                }, '已完成差异与兼容性影响分析')
              }
            >
              <Upload className="w-3.5 h-3.5 text-[#42c997]" /> 校验并预览迁移影响
            </WaxSealButton>

            {impactReport && parsedImportPack && (
              <WaxSealButton
                variant="seal"
                size="sm"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await onApplyUpgrade(parsedImportPack);
                    setImportJson('');
                    setImpactReport(null);
                  }, `已安全升级至 v${parsedImportPack.version}`)
                }
              >
                <Sparkles className="w-3.5 h-3.5" /> 确认升级至 v{parsedImportPack.version}
              </WaxSealButton>
            )}
          </div>

          {impactReport && (
            <div className="bg-[#f5f6f3] border border-[#151817] p-4 space-y-2.5 text-xs">
              <div className="font-bold text-sm text-[#141716]">
                迁移影响报告：{impactReport.fromVersion} → {impactReport.toVersion}（受影响角色：
                {impactReport.affectedCharacterCount}）
              </div>
              {impactReport.warnings.length > 0 && (
                <ul className="list-disc pl-5 text-[#ad2920] space-y-1">
                  {impactReport.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              <div className="space-y-1">
                {impactReport.diffs.map((d, i) => (
                  <div key={i} className="flex items-center gap-2 text-[#353b38]">
                    <span className="font-mono-stat uppercase text-[10px] font-bold px-1.5 py-0.5 bg-[#151817] text-white">
                      {d.changeType}
                    </span>
                    <span>{d.summary}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
