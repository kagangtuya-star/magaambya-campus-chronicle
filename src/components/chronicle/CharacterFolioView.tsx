'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Check,
  Flame,
  HeartHandshake,
  Home,
  Layers,
  Lock,
  Minus,
  Package,
  ScrollText,
  Sparkles,
  UserPlus,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CampaignWorkspaceDTO, SlotOccupancyDTO } from '@/lib/view-models';
import { WaxSealButton } from '@/components/ui/primitives';
import {
  CharacterPortraitPlate,
  GrowthProfileChart,
  MagaambyaCompassReticle,
} from '@/components/ui/GameArt';

export function CharacterFolioView({
  workspace,
  onSpendResource,
  onUseAbility,
  onToggleDormBonus,
  onOpenActionModal,
  onCreateCharacter,
}: {
  workspace: CampaignWorkspaceDTO;
  onSpendResource: (resourceKey: string, amount: number, note?: string) => Promise<void>;
  onUseAbility: (abilityKey: string) => Promise<void>;
  onToggleDormBonus: () => Promise<void>;
  onOpenActionModal: (actionKey?: string, targetId?: string) => void;
  onCreateCharacter?: () => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const {
    campaign,
    activeCharacter,
    derived,
    derivedMilestones,
    tracks,
    resources,
    slots,
    ownedAbilities,
    recentActions,
    dormBonusUsedInWindow,
    rulePack,
  } = workspace;

  if (!activeCharacter) {
    return (
      <div className="ak-slab ak-drafting text-center py-16 px-6 space-y-4 animate-fade-up">
        <div className="w-14 h-14 mx-auto bg-[#151817] text-[#42c997] flex items-center justify-center">
          <UserPlus className="w-7 h-7" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[#141716]">尚未创建角色档案</h2>
        <p className="text-sm text-[#4e5552] max-w-md mx-auto">
          {campaign.role === 'gm'
            ? '在 GM 工坊或下方直接为战役登记第一位学员角色档案。'
            : '请联系 GM 为你创建并分配本战役的角色档案。'}
        </p>
        {campaign.role === 'gm' && onCreateCharacter && (
          <WaxSealButton variant="obsidian" size="lg" onClick={onCreateCharacter}>
            创建角色档案
          </WaxSealButton>
        )}
      </div>
    );
  }

  const totalAcademic = derived['total_academic']?.value ?? 0;
  const academicRank = derived['academic_rank_tier']?.activeTier;
  const socialS = derived['social_network_s']?.value ?? 0;
  const coopTier = derived['coop_points_max']?.activeTier;
  const dormOption = rulePack.dormitoryOptions?.find(
    (d) => d.key === activeCharacter.dormitoryKey
  );

  const academicTracks = tracks.filter((t) => t.track.category === 'academic');
  const extraTotal = tracks
    .filter((t) => t.track.category === 'extracurricular')
    .reduce((sum, t) => sum + t.progress, 0);

  const radarAxes = [
    ...academicTracks.slice(0, 3).map((t) => ({
      label: t.track.name,
      value: t.progress,
      max: 60,
    })),
    { label: '人际网络', value: socialS, max: 120 },
    { label: '业余修习', value: extraTotal, max: 120 },
  ];

  const claimableNodes = [
    ...tracks.flatMap((t) =>
      t.milestones
        .filter((m) => m.status === 'claimable')
        .map((m) => ({ trackName: t.track.name, ms: m }))
    ),
    ...Object.entries(derivedMilestones).flatMap(([, list]) =>
      list
        .filter((m) => m.status === 'claimable')
        .map((m) => ({ trackName: '学术阶级', ms: m }))
    ),
  ];

  const buildSlots = slots.filter((s) => s.slotType === 'build');
  const borrowSlots = slots.filter((s) => s.slotType === 'borrow');

  const handleSpend = async (key: string) => {
    setBusyKey(key);
    try {
      await onSpendResource(key, 1);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Urgent Claimable Strip — Vermilion Arknights Alert Bar */}
      {claimableNodes.length > 0 && (
        <div className="bg-[#151817] text-white border-l-4 border-l-[#d63a2f] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="bg-[#d63a2f] text-white font-mono-stat text-[10px] font-bold px-2 py-0.5 shrink-0">
              READY
            </span>
            <div className="text-xs sm:text-sm font-bold truncate">
              有 {claimableNodes.length} 项成长节点奖励可立即领取：
              <span className="font-normal text-[#cfd6d2] ml-1.5">
                {claimableNodes
                  .slice(0, 3)
                  .map((c) => `${c.trackName}·${c.ms.milestone.title}`)
                  .join(' / ')}
                {claimableNodes.length > 3 ? ' …' : ''}
              </span>
            </div>
          </div>
          <Link
            href={`/campaigns/${campaign.id}/tracks`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#d63a2f] hover:bg-[#b92d23] px-3.5 py-1.5 transition-colors shrink-0"
          >
            前往领取 <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Image-5 Inspired Asymmetric Lobby Composition: Left Operator Standee + Right Modular Command Slabs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 4 COLS: Operator Identity & Botanical Standee Card */}
        <aside className="lg:col-span-4 ak-slab overflow-hidden">
          <div className="ak-drafting p-5 relative overflow-hidden border-b border-[#d4d9d2]">
            <div className="pointer-events-none absolute top-0 right-0 w-24 h-full ak-halftone opacity-50" />
            <MagaambyaCompassReticle className="absolute -bottom-6 -right-6 w-28 h-28 text-[#0e8a5f]/25" />

            <div className="relative flex items-center gap-4">
              <CharacterPortraitPlate
                name={activeCharacter.name}
                level={activeCharacter.level}
                avatarUrl={activeCharacter.avatarUrl}
              />
              <div className="min-w-0 flex-1 space-y-1">
                {academicRank && (
                  <span className="inline-block bg-[#151817] text-[#42c997] font-mono-stat text-[10px] font-bold px-2 py-0.5 tracking-wider">
                    {academicRank.label}
                    {academicRank.englishLabel ? ` // ${academicRank.englishLabel.toUpperCase()}` : ''}
                  </span>
                )}
                <h1 className="font-display text-2xl font-black text-[#141716] leading-tight truncate">
                  {activeCharacter.name}
                </h1>
                <div className="text-xs font-medium text-[#4e5552] truncate">
                  {activeCharacter.ancestryClass || '玛甘比学院学员'}
                  {activeCharacter.title ? ` · 「${activeCharacter.title}」` : ''}
                </div>
              </div>
            </div>
          </div>

          {/* Dormitory Context Strip */}
          {dormOption && (
            <div className="px-4 py-3 bg-[#f5f6f3] border-b border-[#d4d9d2] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#141716]">
                  <Home className="w-3.5 h-3.5 text-[#0e8a5f]" />
                  {dormOption.name}
                </span>
                <button
                  type="button"
                  onClick={onToggleDormBonus}
                  className={cn(
                    'px-2.5 py-0.5 text-[11px] font-bold border transition-colors cursor-pointer',
                    dormBonusUsedInWindow
                      ? 'bg-[#e7eae4] border-[#c5cbc4] text-[#7c8480]'
                      : 'bg-[#151817] border-[#151817] text-white hover:bg-[#0e8a5f] hover:border-[#0e8a5f]'
                  )}
                >
                  {dormBonusUsedInWindow ? '本窗口已用（重置）' : '本窗口可用 · 标记'}
                </button>
              </div>
              <p className="text-[11px] text-[#4e5552] leading-relaxed">
                宿舍情境 +1：{dormOption.focus}
              </p>
            </div>
          )}

          {/* High-Contrast Growth Pentagram */}
          <div className="p-4 bg-white">
            <div className="flex items-center gap-2 mb-1">
              <div className="ak-dot-rule flex-1" />
              <span className="font-mono-stat text-[10px] font-bold text-[#6d7571]">
                GROWTH PROFILE
              </span>
              <div className="ak-dot-rule flex-1" />
            </div>
            <GrowthProfileChart axes={radarAxes} />
          </div>
          <div className="ak-ruler-ticks border-t border-[#d4d9d2]" />
        </aside>

        {/* RIGHT 8 COLS: Asymmetric Modular Slabs (Image 5 Terminal & Modules) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Primary Matte-Black Telemetry Slab (echoing Image 5 'TERMINAL 159/180') */}
          <section className="ak-slab-dark overflow-hidden grid grid-cols-3 divide-x divide-[#2d3330] text-white relative">
            <div className="p-4 sm:p-5 relative overflow-hidden">
              <span className="pointer-events-none select-none absolute -top-2 right-2 font-condensed text-4xl font-bold text-white/[0.06]">
                ACADEMIC
              </span>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 bg-[#1d5ca8]" />
                <span className="text-xs font-bold text-[#aeb6b1]">总学业</span>
              </div>
              <div
                className="font-condensed text-4xl font-bold text-white mt-1 leading-none"
                data-testid="stat-total-academic"
              >
                {totalAcademic}
              </div>
            </div>

            <div className="p-4 sm:p-5 relative overflow-hidden">
              <span className="pointer-events-none select-none absolute -top-2 right-2 font-condensed text-4xl font-bold text-white/[0.06]">
                NETWORK
              </span>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 bg-[#d63a2f]" />
                <span className="text-xs font-bold text-[#aeb6b1]">人际网络 S</span>
              </div>
              <div
                className="font-condensed text-4xl font-bold text-white mt-1 leading-none"
                data-testid="stat-social-s"
              >
                {socialS}
              </div>
            </div>

            <div className="p-4 sm:p-5 relative overflow-hidden">
              <span className="pointer-events-none select-none absolute -top-2 right-2 font-condensed text-4xl font-bold text-white/[0.06]">
                COOP
              </span>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 bg-[#d9820b]" />
                <span className="text-xs font-bold text-[#aeb6b1]">每日协力</span>
              </div>
              <div className="font-condensed text-4xl font-bold text-[#42c997] mt-1 leading-none">
                {coopTier ? coopTier.value : 0}
                <span className="font-mono-stat text-xs font-normal text-[#8c9691] ml-1">
                  / DAY
                </span>
              </div>
            </div>
          </section>

          {/* Daily Resource Pools — High-Density Inline Accounting Bar */}
          <section className="ak-slab overflow-hidden">
            <div className="px-4 py-2 bg-[#f5f6f3] border-b border-[#d4d9d2] flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#141716] flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#d9820b]" />
                每日资源池
              </h2>
              <span className="font-mono-stat text-[11px] text-[#6d7571]">
                DAILY PREP RECOVERY
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#dde2dc]">
              {resources.map((res) => {
                const pct = res.max > 0 ? Math.round((res.current / res.max) * 100) : 0;
                return (
                  <div key={res.key} className="p-3.5 space-y-2 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#4e5552] truncate">
                          {res.name}
                        </div>
                        <div className="font-condensed text-2xl font-bold text-[#141716] mt-0.5 leading-none">
                          <span data-testid={`resource-${res.key}`}>{res.current}</span>
                          <span className="font-mono-stat text-xs font-normal text-[#878f8b]">
                            /{res.max}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={res.current <= 0 || busyKey === res.key}
                        onClick={() => handleSpend(res.key)}
                        title={`消耗 1 点 ${res.name}`}
                        className="p-1.5 bg-[#151817] hover:bg-[#d63a2f] text-white disabled:opacity-25 transition-colors cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="h-1.5 bg-[#e5e8e3] overflow-hidden">
                      <div
                        className="h-full bg-[#d9820b] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Campus Build & Borrow Slot Matrix (Image 4-Style Clean Trays + Status Stamps) */}
          <section className="ak-slab overflow-hidden">
            <div className="px-4 py-2 bg-[#f5f6f3] border-b border-[#d4d9d2] flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#141716] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#0e8a5f]" />
                校园构筑位与共享借用槽
              </h2>
              <Link
                href={`/campaigns/${campaign.id}/tracks`}
                className="font-mono-stat text-xs font-bold text-[#1d5ca8] hover:underline"
              >
                ALL TRACKS →
              </Link>
            </div>

            <div className="p-4 space-y-3 bg-white">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {buildSlots.map((slot) => (
                  <SlotTray key={slot.slotKey} slot={slot} level={activeCharacter.level} />
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-[#e2e6e0]">
                {borrowSlots.map((slot) => (
                  <SlotTray key={slot.slotKey} slot={slot} level={activeCharacter.level} />
                ))}
              </div>
            </div>
          </section>

          {/* Lower Asymmetric Split: Academic Majors + Recent Chronicle */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="ak-slab overflow-hidden flex flex-col relative">
              <div className="px-4 py-2 bg-[#f5f6f3] border-b border-[#d4d9d2] flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#141716] flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#1d5ca8]" />
                  核心学业专业
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenActionModal('academic_study')}
                  disabled={!workspace.activeWindow}
                  className="text-xs font-bold text-[#1d5ca8] hover:underline disabled:opacity-40 cursor-pointer"
                >
                  + 投入进修
                </button>
              </div>

              <div className="p-4 space-y-3.5 flex-1 bg-white">
                {academicTracks.map((item) => {
                  const pct = Math.min(100, Math.round((item.progress / 60) * 100));
                  const claimedCount = item.milestones.filter(
                    (m) => m.status === 'claimed' || m.status === 'equipped'
                  ).length;
                  return (
                    <div key={item.track.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#141716]">{item.track.name}</span>
                        <div className="flex items-center gap-2.5 font-mono-stat">
                          <span className="text-[#7c8480]">
                            {claimedCount}/{item.milestones.length}
                          </span>
                          <span className="font-bold text-[#1d5ca8]">{item.progress} PT</span>
                        </div>
                      </div>
                      <div className="h-1.5 bg-[#e5e8e3] overflow-hidden">
                        <div
                          className="h-full bg-[#1d5ca8] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="ak-slab overflow-hidden flex flex-col">
              <div className="px-4 py-2 bg-[#f5f6f3] border-b border-[#d4d9d2] flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#141716] flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-[#d63a2f]" />
                  近期纪事
                </h2>
                <Link
                  href={`/campaigns/${campaign.id}/calendar`}
                  className="font-mono-stat text-xs font-bold text-[#1d5ca8] hover:underline"
                >
                  LEDGER →
                </Link>
              </div>

              <div className="p-4 flex-1 bg-white">
                {recentActions.length === 0 ? (
                  <div className="text-xs text-[#7c8480] py-6 text-center">
                    点击顶部「执行行动」开始本双周规划。
                  </div>
                ) : (
                  <div className="divide-y divide-[#e5e8e3]">
                    {recentActions.slice(0, 5).map((act) => (
                      <div
                        key={act.id}
                        className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#141716] truncate">
                            {act.actionName}
                            {act.targetLabel ? (
                              <span className="text-[#1d5ca8]"> · {act.targetLabel}</span>
                            ) : null}
                          </div>
                          {act.note && (
                            <div className="text-[#7c8480] truncate mt-0.5">{act.note}</div>
                          )}
                        </div>
                        <div className="shrink-0 text-right font-mono-stat">
                          {act.progressDelta > 0 && (
                            <div className="text-[#0e8a5f] font-bold">+{act.progressDelta}</div>
                          )}
                          <div className="text-[10px] text-[#7c8480]">{act.windowName}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Owned Campus Abilities */}
          <section className="ak-slab overflow-hidden">
            <div className="px-4 py-2 bg-[#f5f6f3] border-b border-[#d4d9d2] flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#141716] flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#0e8a5f]" />
                已掌握校园能力
              </h2>
              <span className="font-mono-stat text-xs font-bold text-[#6d7571]">
                {ownedAbilities.length} ACTIVE
              </span>
            </div>

            <div className="p-4 bg-white">
              {ownedAbilities.length === 0 ? (
                <div className="text-xs text-[#7c8480] py-3 text-center">
                  推进轨道并领取节点后，已解锁的能力将陈列于此。
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ownedAbilities.map((ab) => (
                    <div
                      key={ab.key}
                      className="p-3 bg-[#f5f6f3] border border-[#d4d9d2] border-l-3 border-l-[#0e8a5f] flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-[#141716]">{ab.name}</span>
                          {ab.actionCost && (
                            <span className="font-mono-stat text-[10px] font-bold px-1.5 py-0.5 bg-[#151817] text-white">
                              {ab.actionCost}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#4e5552] mt-1 leading-relaxed">
                          {ab.description}
                        </p>
                      </div>
                      {ab.resourceKey && (
                        <WaxSealButton
                          variant="obsidian"
                          size="sm"
                          onClick={() => onUseAbility(ab.key)}
                          className="shrink-0"
                        >
                          发动
                        </WaxSealButton>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function SlotTray({ slot, level }: { slot: SlotOccupancyDTO; level: number }) {
  const lockedByLevel = level < slot.minLevel;
  const occupied = Boolean(slot.installedLabel);
  return (
    <div
      className={cn(
        'p-3 border transition-colors relative overflow-hidden',
        occupied
          ? 'bg-[#e4f4ee] border-[#0e8a5f] border-l-4 text-[#141716]'
          : lockedByLevel
            ? 'bg-[#f5f6f3] border-[#d4d9d2] text-[#7c8480]'
            : 'bg-white border-[#bfc6bf] text-[#141716]'
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-bold flex items-center gap-1.5 text-[#141716]">
          {slot.slotType === 'borrow' ? (
            <Package className="w-3.5 h-3.5 text-[#1d5ca8]" />
          ) : (
            <HeartHandshake className="w-3.5 h-3.5 text-[#0e8a5f]" />
          )}
          {slot.name}
        </span>
        <span className="font-mono-stat text-[10px] font-bold px-1.5 py-0.2 bg-[#151817] text-white">
          LV.{slot.minLevel}+
        </span>
      </div>
      <div className="mt-2 text-xs flex items-center gap-1.5">
        {occupied ? (
          <>
            <Check className="w-3.5 h-3.5 text-[#0e8a5f] shrink-0 stroke-[3]" />
            <span className="font-bold text-[#096746]">{slot.installedLabel}</span>
          </>
        ) : lockedByLevel ? (
          <>
            <Lock className="w-3 h-3 opacity-60 shrink-0" />
            <span>需角色 {slot.minLevel} 级解锁</span>
          </>
        ) : (
          <span className="text-[#4e5552]">
            空闲{slot.maxFeatLevel ? `（最高 ${slot.maxFeatLevel} 级专长）` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
