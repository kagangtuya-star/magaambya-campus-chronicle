'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  Plus,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EvaluatedMilestone } from '@/engine/types';
import type { CampaignWorkspaceDTO, TrackWithStateDTO } from '@/lib/view-models';
import {
  SlideOverGrimoire,
  StatusChip,
  WaxSealButton,
} from '@/components/ui/primitives';
import { MagaambyaCompassReticle } from '@/components/ui/GameArt';

function getNextMilestone(milestones: EvaluatedMilestone[]): EvaluatedMilestone | null {
  const claimable = milestones.find((m) => m.status === 'claimable');
  if (claimable) return claimable;
  const waiting = milestones.find((m) => m.status === 'progress_met_condition_unmet');
  if (waiting) return waiting;
  const pending = milestones.find((m) => m.status === 'pending_approval');
  if (pending) return pending;
  const locked = milestones.find((m) => m.status === 'locked');
  return locked || milestones[milestones.length - 1] || null;
}

const ACADEMIC_WATERMARKS: Record<string, string> = {
  spell_theory: 'THEORY',
  spell_technique: 'TECHNIQUE',
  spell_craft: 'CRAFT',
};

export function TracksBoardView({
  workspace,
  onClaimMilestone,
  onOpenActionModal,
}: {
  workspace: CampaignWorkspaceDTO;
  onClaimMilestone: (payload: {
    trackKey: string;
    milestoneKey: string;
    rewardKey: string;
    selectedSlotKey?: string;
    selectedOption?: string;
  }) => Promise<void>;
  onOpenActionModal: (actionKey?: string, targetId?: string) => void;
}) {
  const { rulePack, tracks, derived, derivedMilestones, slots, activeCharacter, activeWindow } =
    workspace;
  const nonSocialCategories = rulePack.trackCategories.filter((c) => c.key !== 'social');

  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const academicTracks = useMemo(
    () => tracks.filter((t) => t.track.category === 'academic'),
    [tracks]
  );
  const specialtyTracks = useMemo(
    () => tracks.filter((t) => t.track.category !== 'academic'),
    [tracks]
  );

  const [selectedSpecialtyKey, setSelectedSpecialtyKey] = useState<string>(
    specialtyTracks[0]?.track.key || ''
  );
  const [selectedReticleKey, setSelectedReticleKey] = useState<string | null>(null);

  const [drawerState, setDrawerState] = useState<
    | { kind: 'milestone'; trackName: string; item: EvaluatedMilestone }
    | { kind: 'track'; entry: TrackWithStateDTO }
    | null
  >(null);

  const [selectedSlotKey, setSelectedSlotKey] = useState('');
  const [selectedOption, setSelectedOption] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const activeSpecialty: TrackWithStateDTO | null =
    specialtyTracks.find((t) => t.track.key === selectedSpecialtyKey) ||
    specialtyTracks[0] ||
    null;

  const activeReticleMilestone: EvaluatedMilestone | null = useMemo(() => {
    if (!activeSpecialty) return null;
    if (selectedReticleKey) {
      const found = activeSpecialty.milestones.find(
        (m) => m.milestone.key === selectedReticleKey
      );
      if (found) return found;
    }
    return getNextMilestone(activeSpecialty.milestones);
  }, [activeSpecialty, selectedReticleKey]);

  const academicRankMilestones = derivedMilestones['total_academic'] || [];
  const totalAcademic = derived['total_academic']?.value ?? 0;
  const currentRankTier = derived['academic_rank_tier']?.activeTier;
  const nextRankMs = getNextMilestone(academicRankMilestones);

  const totalClaimableCount = useMemo(() => {
    const trackReady = tracks.reduce(
      (sum, t) => sum + t.milestones.filter((m) => m.status === 'claimable').length,
      0
    );
    const rankReady = academicRankMilestones.filter((m) => m.status === 'claimable').length;
    return trackReady + rankReady;
  }, [tracks, academicRankMilestones]);

  const getActionKeyForCategory = (category: string) =>
    rulePack.actions.find(
      (a) => a.targetType === 'track_category' && a.targetCategory === category
    )?.key;

  const resetClaimForm = () => {
    setSelectedSlotKey('');
    setSelectedOption('');
    setError('');
  };

  const openMilestoneDrawer = (trackName: string, item: EvaluatedMilestone) => {
    resetClaimForm();
    setDrawerState({ kind: 'milestone', trackName, item });
  };

  const openTrackDrawer = (entry: TrackWithStateDTO) => {
    resetClaimForm();
    setDrawerState({ kind: 'track', entry });
  };

  const handleClaim = async (item: EvaluatedMilestone, rewardKey: string) => {
    setSubmitting(true);
    setError('');
    try {
      await onClaimMilestone({
        trackKey: item.trackKey,
        milestoneKey: item.milestone.key,
        rewardKey,
        selectedSlotKey: selectedSlotKey || undefined,
        selectedOption: selectedOption.trim() || undefined,
      });
      setDrawerState(null);
      resetClaimForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : '领取失败');
    } finally {
      setSubmitting(false);
    }
  };

  const showAcademicSection = selectedCategory === 'all' || selectedCategory === 'academic';
  const showSpecialtySection =
    selectedCategory === 'all' || selectedCategory !== 'academic';
  const visibleSpecialties =
    selectedCategory === 'all'
      ? specialtyTracks
      : specialtyTracks.filter((t) => t.track.category === selectedCategory);

  const renderRewardClaimBox = (item: EvaluatedMilestone) => (
    <div className="space-y-2.5 pt-2.5 border-t border-[#d4d9d2]">
      {item.unmetReasons.length > 0 && (
        <div className="bg-[#fdf2df] border-l-3 border-[#d9820b] p-2.5 space-y-1">
          <div className="text-[11px] font-bold text-[#9b5904] flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            前置条件未满足
          </div>
          <ul className="text-xs text-[#7c4704] list-disc pl-4 space-y-0.5">
            {item.unmetReasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {item.milestone.rewards.map((reward) => {
        const buildSlotEffect = reward.effects.find((e) => e.type === 'QUALIFY_BUILD_SLOT');
        const choiceEffect = reward.effects.find((e) => e.type === 'GRANT_CHOICE');

        return (
          <div
            key={reward.key}
            className="bg-white border border-[#d4d9d2] p-3 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#141716]">{reward.name}</div>
                <div className="text-xs text-[#4e5552] mt-0.5 leading-relaxed">
                  {reward.description}
                </div>
              </div>
              <span className="font-mono-stat text-[10px] font-bold px-1.5 py-0.5 bg-[#eef0ec] text-[#4e5552] shrink-0">
                报酬
              </span>
            </div>

            {item.status === 'claimable' && (
              <div className="space-y-2.5 pt-2 border-t border-[#e5e8e3]">
                {buildSlotEffect && buildSlotEffect.type === 'QUALIFY_BUILD_SLOT' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4e5552] mb-1">
                      安装至校园构筑位（留空则改领替代技能专长）
                    </label>
                    <select
                      value={selectedSlotKey}
                      onChange={(e) => setSelectedSlotKey(e.target.value)}
                      className="w-full ak-input px-2.5 py-1.5 text-xs"
                    >
                      <option value="">不占用构筑位（改领替代技能专长）</option>
                      {buildSlotEffect.allowedSlotKeys.map((sk) => {
                        const slot = slots.find((s) => s.slotKey === sk);
                        const occupied = Boolean(slot?.installedLabel);
                        const levelLocked =
                          activeCharacter && slot && activeCharacter.level < slot.minLevel;
                        return (
                          <option
                            key={sk}
                            value={sk}
                            disabled={occupied || Boolean(levelLocked)}
                          >
                            {slot?.name || sk}
                            {occupied
                              ? `（已占用：${slot?.installedLabel}）`
                              : levelLocked
                                ? `（需 Lv.${slot?.minLevel}）`
                                : '（空闲）'}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                {(choiceEffect || buildSlotEffect) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4e5552] mb-1">
                      登记具体专长 / 技能 / 语言选择
                    </label>
                    <input
                      value={selectedOption}
                      onChange={(e) => setSelectedOption(e.target.value)}
                      placeholder="例如：奥法辨识 / 战地医疗 / 姆旺吉语..."
                      className="w-full ak-input px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}

                {error && <div className="text-xs text-[#d63a2f] font-semibold">{error}</div>}

                <WaxSealButton
                  variant="seal"
                  size="md"
                  className="w-full"
                  disabled={submitting}
                  onClick={() => handleClaim(item, reward.key)}
                  data-testid="claim-milestone-reward-btn"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {item.milestone.requiresApproval || reward.requiresApproval
                    ? '提交 GM 审批'
                    : '领取节点奖励'}
                </WaxSealButton>
              </div>
            )}

            {(item.status === 'claimed' || item.status === 'equipped') && (
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0e8a5f]">
                <CheckCircle2 className="w-3.5 h-3.5" /> 已拥有 · 写入角色状态
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  // Staggered geometric coordinates for the 5 reticle nodes inside the right-hand Image-3 diagram
  const RETICLE_POSITIONS = [
    { x: 14, y: 28 },
    { x: 34, y: 66 },
    { x: 52, y: 26 },
    { x: 70, y: 68 },
    { x: 88, y: 30 },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header Bar with Matte-Black Inverted Tab Strip (echoing Image 4) */}
      <div className="ak-slab overflow-hidden">
        <div className="bg-[#151817] text-white px-4 sm:px-5 pt-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex items-end gap-4">
            <div className="bg-white text-[#141716] px-4 py-2 font-display text-lg sm:text-xl font-black tracking-wide">
              <h1>成长轨道</h1>
            </div>
            <div className="pb-2 text-xs text-[#b5bdb8] hidden sm:flex items-center gap-2.5">
              {activeCharacter && (
                <span>
                  <strong className="text-white">{activeCharacter.name}</strong> · LV.
                  {String(activeCharacter.level).padStart(2, '0')}
                </span>
              )}
              {totalClaimableCount > 0 && (
                <span className="px-2 py-0.5 bg-[#d63a2f] text-white font-bold text-[11px]">
                  {totalClaimableCount} 项可领取
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 pb-2 sm:pb-0">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={cn(
                'px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer',
                selectedCategory === 'all'
                  ? 'bg-[#eef0ec] text-[#141716]'
                  : 'text-[#a4ada7] hover:text-white'
              )}
            >
              全部 ({tracks.length})
            </button>
            {nonSocialCategories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key)}
                className={cn(
                  'px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer',
                  selectedCategory === cat.key
                    ? 'bg-[#eef0ec] text-[#141716]'
                    : 'text-[#a4ada7] hover:text-white'
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* TIER 1: Arknights Connected Operation Node Map for Academic Rank (Image 1!) */}
      {academicRankMilestones.length > 0 && showAcademicSection && (
        <section className="ak-slab ak-drafting relative overflow-hidden">
          {/* Subtle halftone & compass graphic anchored in upper-right */}
          <div className="pointer-events-none absolute top-0 right-0 w-44 h-full ak-halftone opacity-55" />
          <MagaambyaCompassReticle className="hidden md:block absolute -top-2 right-52 w-24 h-24 text-[#1d5ca8]/35" />

          <div className="relative p-4 sm:p-5 space-y-4">
            {/* Top Telemetry Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="bg-[#151817] text-white font-condensed text-xs font-bold px-2.5 py-1 tracking-widest">
                  ACADEMIC RANK
                </span>
                <h2 className="font-display text-lg font-bold text-[#141716]">
                  学术阶级晋升轨道
                </h2>
                {currentRankTier && (
                  <span className="px-2 py-0.5 text-xs font-bold bg-[#0e8a5f] text-white">
                    {currentRankTier.label}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4">
                {nextRankMs && nextRankMs.status !== 'claimed' && (
                  <div className="hidden md:block text-right text-xs">
                    <div className="text-[10px] font-mono-stat uppercase text-[#6d7571]">
                      NEXT ELEVATION
                    </div>
                    <div className="font-bold text-[#141716]">
                      {nextRankMs.milestone.title}
                      {nextRankMs.status === 'claimable' ? (
                        <span className="ml-1.5 text-[#d63a2f]">· READY</span>
                      ) : (
                        <span className="ml-1.5 font-mono-stat text-[#1d5ca8]">
                          -{Math.max(0, nextRankMs.milestone.threshold - totalAcademic)} PT
                        </span>
                      )}
                    </div>
                  </div>
                )}
                <div className="bg-[#151817] text-white px-3.5 py-1.5 flex items-baseline gap-1.5">
                  <span className="font-condensed text-2xl font-bold leading-none">
                    {totalAcademic}
                  </span>
                  <span className="font-mono-stat text-[11px] text-[#9aa39e]">/ 156 PT</span>
                </div>
              </div>
            </div>

            {/* Connected Stage Node Path (Image 1 MT-EX-1..MT-EX-5 Style!) */}
            <div className="relative pt-1 pb-2">
              {/* Connecting structural horizontal path line on desktop */}
              <div className="hidden sm:block absolute left-8 right-8 top-1/2 -translate-y-1/2 h-[3px] bg-[#151817]/20 z-0">
                <div
                  className="h-full bg-[#0e8a5f] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((totalAcademic / 156) * 100))}%` }}
                />
              </div>

              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-5 gap-3">
                {academicRankMilestones.map((ms, idx) => {
                  const isClaimed = ms.status === 'claimed' || ms.status === 'equipped';
                  const isClaimable = ms.status === 'claimable';
                  const isWaiting = ms.status === 'progress_met_condition_unmet';
                  const isPending = ms.status === 'pending_approval';

                  return (
                    <button
                      key={ms.milestone.key}
                      type="button"
                      onClick={() => openMilestoneDrawer('学术阶级', ms)}
                      className={cn(
                        'text-left bg-white border transition-all cursor-pointer shadow-xs hover:-translate-y-0.5 group',
                        isClaimable
                          ? 'border-[#d63a2f] ring-1 ring-[#d63a2f]'
                          : isClaimed
                            ? 'border-[#151817]'
                            : 'border-[#bfc6bf] hover:border-[#151817]'
                      )}
                    >
                      {/* Iconic Arknights Black Top Cap */}
                      <div
                        className={cn(
                          'px-2.5 py-1 flex items-center justify-between font-mono-stat text-[10px] font-bold tracking-wider',
                          isClaimable
                            ? 'bg-[#d63a2f] text-white'
                            : isClaimed
                              ? 'bg-[#0e8a5f] text-white'
                              : 'bg-[#151817] text-[#dce2de]'
                        )}
                      >
                        <span>RANK-0{idx + 1}</span>
                        <span>{ms.milestone.threshold} PT</span>
                      </div>

                      {/* Crisp White Node Body with Hex Icon */}
                      <div className="p-2.5 flex items-center gap-2.5">
                        <span
                          className={cn(
                            'w-7 h-7 shrink-0 flex items-center justify-center border-2 rounded-full',
                            isClaimable && 'bg-[#d63a2f] border-[#d63a2f] text-white animate-seal-pulse',
                            isClaimed && 'bg-[#151817] border-[#151817] text-white',
                            isWaiting && 'bg-[#fdf2df] border-[#d9820b] text-[#9b5904]',
                            isPending && 'bg-[#6d3fa0] border-[#6d3fa0] text-white',
                            ms.status === 'locked' && 'bg-[#f5f6f3] border-[#adb5b0] text-[#7c8480]'
                          )}
                        >
                          {isClaimed ? (
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          ) : isClaimable ? (
                            <Sparkles className="w-3.5 h-3.5" />
                          ) : isPending ? (
                            <Clock className="w-3 h-3" />
                          ) : isWaiting ? (
                            <ShieldAlert className="w-3 h-3" />
                          ) : (
                            <Lock className="w-3 h-3" />
                          )}
                        </span>

                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-[#141716] truncate group-hover:text-[#0e8a5f] transition-colors">
                            {ms.milestone.title}
                          </div>
                          <div className="font-mono-stat text-[10px] text-[#6d7571]">
                            {isClaimable
                              ? '可立即晋升 →'
                              : ms.milestone.minLevel
                                ? `LV.${ms.milestone.minLevel}+`
                                : 'INITIATE'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="ak-ruler-ticks border-t border-[#d4d9d2]" />
        </section>
      )}

      {/* TIER 2: Core Academic Majors — Arknights Modular Typographic Slabs (Image 5!) */}
      {showAcademicSection && academicTracks.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
            <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
              <h2 className="font-display text-lg font-bold text-[#141716] flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-[#1d5ca8] inline-block" />
                核心学业专业
              </h2>
              <span className="text-xs text-[#6d7571]">
                累计学分同步计入总学业值，解锁对应专业研究资格
              </span>
            </div>
          </div>

          <div
            className={cn(
              'grid grid-cols-1 gap-4',
              academicTracks.length === 3
                ? 'md:grid-cols-3'
                : academicTracks.length === 4
                  ? 'md:grid-cols-2 xl:grid-cols-4'
                  : 'md:grid-cols-2 lg:grid-cols-3'
            )}
          >
            {academicTracks.map((entry) => {
              const cap = entry.track.milestoneCap ?? entry.effectiveCap ?? 60;
              const pct = Math.min(100, Math.round((entry.progress / Math.max(cap, 1)) * 100));
              const nextMs = getNextMilestone(entry.milestones);
              const claimableCount = entry.milestones.filter(
                (m) => m.status === 'claimable'
              ).length;
              const actionKey = getActionKeyForCategory(entry.track.category);
              const bgWord =
                ACADEMIC_WATERMARKS[entry.track.key] ||
                (entry.track.englishName || 'ACADEMIC').toUpperCase();

              return (
                <article
                  key={entry.track.key}
                  className="ak-slab relative overflow-hidden flex flex-col justify-between border-l-4 border-l-[#1d5ca8]"
                >
                  {/* Clipped Image-5 Style Structural Header Typography */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute -top-2 right-2 font-condensed text-5xl font-bold tracking-wider text-[#151817]/[0.05] leading-none"
                  >
                    {bgWord}
                  </span>

                  <div className="p-4 space-y-3 relative">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display text-lg font-bold text-[#141716]">
                            {entry.track.name}
                          </h3>
                          {claimableCount > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#d63a2f] text-white">
                              可领 {claimableCount}
                            </span>
                          )}
                        </div>
                        <div className="font-mono-stat text-[11px] text-[#6d7571] mt-0.5">
                          PROGRESS {pct}%
                        </div>
                      </div>

                      <div
                        className="font-condensed text-3xl font-bold text-[#141716] leading-none shrink-0"
                        data-testid={`track-progress-${entry.track.key}`}
                      >
                        {entry.progress}
                        <span className="text-sm font-normal text-[#878f8b]">/{cap}</span>
                      </div>
                    </div>

                    {/* Sharp Precision Rail + 5 Threshold Triggers */}
                    <div className="space-y-1.5">
                      <div className="h-1.5 bg-[#e2e6e0] overflow-hidden">
                        <div
                          className="h-full bg-[#1d5ca8] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {entry.milestones.map((ms) => {
                          const isClaimed =
                            ms.status === 'claimed' || ms.status === 'equipped';
                          const isClaimable = ms.status === 'claimable';
                          const isWaiting = ms.status === 'progress_met_condition_unmet';
                          return (
                            <button
                              key={ms.milestone.key}
                              type="button"
                              onClick={() => openMilestoneDrawer(entry.track.name, ms)}
                              title={`${ms.milestone.title} (${ms.milestone.threshold}点)`}
                              className={cn(
                                'py-1 border text-center font-mono-stat text-[10px] font-bold transition-colors cursor-pointer',
                                isClaimable
                                  ? 'bg-[#d63a2f] text-white border-[#d63a2f]'
                                  : isClaimed
                                    ? 'bg-[#151817] text-white border-[#151817]'
                                    : isWaiting
                                      ? 'bg-[#fdf2df] text-[#9b5904] border-[#d9820b]'
                                      : 'bg-[#f5f6f3] text-[#6d7571] border-[#d4d9d2] hover:border-[#151817] hover:text-[#141716]'
                              )}
                            >
                              {ms.milestone.threshold}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {nextMs && (
                      <button
                        type="button"
                        onClick={() => openMilestoneDrawer(entry.track.name, nextMs)}
                        className={cn(
                          'w-full text-left px-3 py-2 border text-xs transition-colors cursor-pointer flex items-center justify-between gap-2',
                          nextMs.status === 'claimable'
                            ? 'bg-[#fceae8] border-[#d63a2f] text-[#ad2920]'
                            : 'bg-[#f5f6f3] border-[#d4d9d2] hover:border-[#151817] text-[#141716]'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="font-mono-stat text-[10px] text-[#6d7571]">
                            {nextMs.status === 'claimable'
                              ? 'CLAIMABLE REWARD'
                              : `NEXT · ${nextMs.milestone.threshold} PT${nextMs.milestone.minLevel ? ` / LV.${nextMs.milestone.minLevel}` : ''}`}
                          </div>
                          <div className="font-bold truncate">{nextMs.milestone.title}</div>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-[#6d7571] shrink-0" />
                      </button>
                    )}
                  </div>

                  <div className="px-4 py-2.5 bg-[#f5f6f3] border-t border-[#d4d9d2] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openTrackDrawer(entry)}
                      className="text-xs font-bold text-[#1d5ca8] hover:underline cursor-pointer"
                    >
                      节点档案
                    </button>
                    {actionKey && activeWindow && (
                      <button
                        type="button"
                        onClick={() => onOpenActionModal(actionKey, entry.track.key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#151817] hover:bg-[#1d5ca8] text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> 投入行动
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* TIER 3: Extracurricular Specialties — Directly Inspired by Image 3 (Roster + Interactive Reticle Path + Dotted-Rule Spec Sheet) */}
      {showSpecialtySection && visibleSpecialties.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
            <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
              <h2 className="font-display text-lg font-bold text-[#141716] flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-[#0e8a5f] inline-block" />
                业余活动修习目录
              </h2>
              <span className="text-xs text-[#6d7571]">
                左侧切换修习方向，右侧点选五阶准星节点查看完整奖励与领取
              </span>
            </div>
            <span className="font-mono-stat text-xs font-bold text-[#6d7571]">
              {visibleSpecialties.length} TRACKS
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT 6 COLS: High-Contrast Graphic Roster */}
            <div className="lg:col-span-6 ak-slab divide-y divide-[#dde2dc] overflow-hidden">
              {visibleSpecialties.map((entry, idx) => {
                const isSelected = activeSpecialty?.track.key === entry.track.key;
                const cap = entry.track.milestoneCap ?? entry.effectiveCap ?? 60;
                const nextMs = getNextMilestone(entry.milestones);
                const claimableCount = entry.milestones.filter(
                  (m) => m.status === 'claimable'
                ).length;
                const claimedCount = entry.milestones.filter(
                  (m) => m.status === 'claimed' || m.status === 'equipped'
                ).length;
                const actionKey = getActionKeyForCategory(entry.track.category);

                return (
                  <div
                    key={entry.track.key}
                    onClick={() => {
                      setSelectedSpecialtyKey(entry.track.key);
                      setSelectedReticleKey(null);
                      resetClaimForm();
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        openTrackDrawer(entry);
                      }
                    }}
                    className={cn(
                      'px-4 py-3 transition-colors cursor-pointer flex items-center justify-between gap-3',
                      isSelected
                        ? 'lg:bg-[#151817] lg:text-white lg:border-l-4 lg:border-l-[#0e8a5f] bg-[#e4f4ee]'
                        : 'bg-white hover:bg-[#f5f6f3]'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {/* Circular Image-3 Badge with Quarter-Arc */}
                      <div
                        className={cn(
                          'w-10 h-10 rounded-full border-2 flex items-center justify-center shrink-0 font-editorial text-sm font-bold relative',
                          isSelected
                            ? 'lg:border-[#0e8a5f] lg:bg-[#232826] lg:text-[#42c997] border-[#0e8a5f] bg-white text-[#0e8a5f]'
                            : 'border-[#151817]/25 bg-[#f5f6f3] text-[#141716]'
                        )}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-bold text-sm truncate">
                            {entry.track.name}
                          </span>
                          {claimableCount > 0 && (
                            <span className="px-1.5 py-0.2 bg-[#d63a2f] text-white text-[10px] font-bold">
                              可领 {claimableCount}
                            </span>
                          )}
                          <span
                            className={cn(
                              'font-mono-stat text-[10px]',
                              isSelected ? 'lg:text-[#9aa39e] text-[#4e5552]' : 'text-[#7c8480]'
                            )}
                          >
                            {claimedCount}/{entry.milestones.length} 阶
                          </span>
                        </div>

                        {/* 5-Segment Micro Bar + Next Node */}
                        <div className="flex items-center gap-1 mt-1.5 max-w-[230px]">
                          {entry.milestones.map((ms, i) => {
                            const prevThresh =
                              i === 0 ? 0 : entry.milestones[i - 1].milestone.threshold;
                            const segSpan = Math.max(ms.milestone.threshold - prevThresh, 1);
                            const segFill = Math.max(
                              0,
                              Math.min(100, ((entry.progress - prevThresh) / segSpan) * 100)
                            );
                            return (
                              <div
                                key={ms.milestone.key}
                                className={cn(
                                  'flex-1 h-1.5 overflow-hidden',
                                  isSelected ? 'lg:bg-[#2f3633] bg-[#d4d9d2]' : 'bg-[#e2e6e0]'
                                )}
                              >
                                <div
                                  className={cn(
                                    'h-full',
                                    ms.status === 'claimable' ? 'bg-[#d63a2f]' : 'bg-[#0e8a5f]'
                                  )}
                                  style={{ width: `${segFill}%` }}
                                />
                              </div>
                            );
                          })}
                        </div>

                        {nextMs && (
                          <div
                            className={cn(
                              'text-[11px] mt-1 truncate',
                              isSelected ? 'lg:text-[#c5cdc8] text-[#4e5552]' : 'text-[#5a635e]'
                            )}
                          >
                            <span className="font-mono-stat font-semibold">
                              {nextMs.milestone.threshold}点
                            </span>{' '}
                            {nextMs.milestone.title}
                            {nextMs.milestone.minLevel ? ` · Lv.${nextMs.milestone.minLevel}` : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Giant Editorial Fraction + Action */}
                    <div className="flex items-center gap-3 shrink-0">
                      <div
                        className="font-editorial text-2xl font-bold leading-none text-right"
                        data-testid={`track-progress-${entry.track.key}`}
                      >
                        {entry.progress}
                        <span
                          className={cn(
                            'text-xs font-mono-stat font-normal',
                            isSelected ? 'lg:text-[#8c9691] text-[#7c8480]' : 'text-[#878f8b]'
                          )}
                        >
                          /{cap}
                        </span>
                      </div>

                      {actionKey && activeWindow && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenActionModal(actionKey, entry.track.key);
                          }}
                          className={cn(
                            'px-2.5 py-1 text-[11px] font-bold border transition-colors cursor-pointer',
                            isSelected
                              ? 'lg:bg-[#0e8a5f] lg:border-[#0e8a5f] lg:text-white lg:hover:bg-[#12a572] bg-[#151817] border-[#151817] text-white'
                              : 'bg-white border-[#151817] text-[#141716] hover:bg-[#151817] hover:text-white'
                          )}
                        >
                          + 投入
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* RIGHT 6 COLS: Image-3 Inspired Interactive Reticle Path + Dotted-Rule Specification Sheet (Desktop) */}
            {activeSpecialty && (
              <aside className="hidden lg:block lg:col-span-6 sticky top-24 ak-slab overflow-hidden">
                {/* Interactive 5-Node Reticle Drafting Canvas */}
                <div className="ak-drafting relative border-b border-[#d4d9d2]">
                  <div className="px-5 pt-4 pb-2 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="bg-[#0e8a5f] text-white font-mono-stat text-[10px] font-bold px-2 py-0.5">
                          EXTRACURRICULAR
                        </span>
                        <h3 className="font-display text-xl font-bold text-[#141716]">
                          {activeSpecialty.track.name}
                        </h3>
                      </div>
                      <p className="text-xs text-[#4e5552] mt-1">
                        {activeSpecialty.track.description}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-editorial text-4xl font-bold text-[#141716] leading-none">
                        {activeSpecialty.progress}
                        <span className="text-sm font-mono-stat font-normal text-[#7c8480]">
                          /{activeSpecialty.track.milestoneCap ?? 60}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Staggered Reticle Path Diagram (Image 3 Signature!) */}
                  <div className="relative h-44 mx-4 my-1 select-none">
                    {/* Connecting Vector Lines SVG */}
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      {activeSpecialty.milestones.slice(0, 5).map((ms, idx) => {
                        if (idx === 0) return null;
                        const prev = RETICLE_POSITIONS[idx - 1];
                        const curr = RETICLE_POSITIONS[idx];
                        const reached = activeSpecialty.progress >= ms.milestone.threshold;
                        return (
                          <line
                            key={ms.milestone.key}
                            x1={prev.x}
                            y1={prev.y}
                            x2={curr.x}
                            y2={curr.y}
                            stroke={reached ? '#0e8a5f' : '#151817'}
                            strokeOpacity={reached ? 0.9 : 0.25}
                            strokeWidth={reached ? '0.9' : '0.6'}
                            strokeDasharray={reached ? undefined : '1.5 1.5'}
                          />
                        );
                      })}
                    </svg>

                    {/* 5 Interactive Numbered Circular Reticle Medallions */}
                    {activeSpecialty.milestones.slice(0, 5).map((ms, idx) => {
                      const pos = RETICLE_POSITIONS[idx] || { x: 50, y: 50 };
                      const isFocused =
                        activeReticleMilestone?.milestone.key === ms.milestone.key;
                      const isClaimed =
                        ms.status === 'claimed' || ms.status === 'equipped';
                      const isClaimable = ms.status === 'claimable';

                      return (
                        <button
                          key={ms.milestone.key}
                          type="button"
                          onClick={() => {
                            resetClaimForm();
                            setSelectedReticleKey(ms.milestone.key);
                          }}
                          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer group focus:outline-none"
                        >
                          {/* Square Reticle Frame (Image 3) */}
                          <div
                            className={cn(
                              'w-14 h-14 flex items-center justify-center relative transition-transform duration-150',
                              isFocused ? 'scale-110' : 'group-hover:scale-105'
                            )}
                          >
                            {/* Corner brackets */}
                            <span
                              className={cn(
                                'absolute inset-0 border transition-colors',
                                isFocused
                                  ? 'border-[#151817]'
                                  : 'border-[#151817]/20 group-hover:border-[#151817]/60'
                              )}
                            />
                            {/* Inner Circle Medallion */}
                            <span
                              className={cn(
                                'w-10 h-10 rounded-full flex flex-col items-center justify-center border-2 transition-colors',
                                isClaimable
                                  ? 'bg-[#d63a2f] border-[#151817] text-white animate-seal-pulse'
                                  : isClaimed
                                    ? 'bg-[#0e8a5f] border-[#151817] text-white'
                                    : isFocused
                                      ? 'bg-[#151817] border-[#151817] text-white'
                                      : 'bg-white border-[#7c8480] text-[#4e5552]'
                              )}
                            >
                              {isClaimed ? (
                                <Check className="w-4 h-4 stroke-[3]" />
                              ) : isClaimable ? (
                                <Sparkles className="w-4 h-4" />
                              ) : (
                                <span className="font-mono-stat text-[11px] font-bold">
                                  {ms.milestone.threshold}
                                </span>
                              )}
                            </span>

                            {/* Signature Image-3 Corner Triangle Index Tag */}
                            <span
                              className={cn(
                                'absolute -bottom-1.5 -right-1.5 px-1.5 py-0.2 font-condensed text-[10px] font-bold leading-tight',
                                isFocused
                                  ? 'bg-[#0e8a5f] text-white'
                                  : 'bg-[#151817] text-white'
                              )}
                            >
                              {idx + 1}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="ak-ruler-ticks border-t border-[#d4d9d2]" />
                </div>

                {/* Image-3 Inspired Dotted-Rule Specification Pane */}
                {activeReticleMilestone && (
                  <div className="p-5 bg-white space-y-4">
                    {/* Dotted-Rule Centered Header */}
                    <div className="flex items-center gap-3">
                      <div className="ak-dot-rule flex-1" />
                      <div className="text-center shrink-0">
                        <div className="font-mono-stat text-[10px] font-bold text-[#6d7571]">
                          THRESHOLD {activeReticleMilestone.milestone.threshold} PT ·{' '}
                          {activeReticleMilestone.milestone.minLevel
                            ? `LV.${activeReticleMilestone.milestone.minLevel}+`
                            : 'ALL LV'}
                        </div>
                        <div className="font-display text-lg font-bold text-[#141716]">
                          {activeReticleMilestone.milestone.title}
                        </div>
                      </div>
                      <div className="ak-dot-rule flex-1" />
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <StatusChip status={activeReticleMilestone.status} />
                      <span className="font-mono-stat text-[#4e5552]">
                        当前 {activeReticleMilestone.progress} /{' '}
                        {activeReticleMilestone.milestone.threshold} 点
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-[#353b38] leading-relaxed bg-[#f5f6f3] p-3.5 border-l-3 border-[#151817]">
                      {activeReticleMilestone.milestone.description}
                    </p>

                    {renderRewardClaimBox(activeReticleMilestone)}

                    {/* Bottom Action Pill (echoing Image 3's '接取订单 -1' CTA) */}
                    {getActionKeyForCategory(activeSpecialty.track.category) &&
                      activeWindow && (
                        <div className="pt-2 flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenActionModal(
                                getActionKeyForCategory(activeSpecialty.track.category),
                                activeSpecialty.track.key
                              )
                            }
                            className="inline-flex items-center gap-3 pl-5 pr-3 py-2 rounded-full bg-[#151817] hover:bg-[#0e8a5f] text-white text-xs font-bold transition-colors shadow-sm cursor-pointer"
                          >
                            <span>投入「{activeSpecialty.track.name}」修习</span>
                            <span className="font-mono-stat text-[11px] px-2 py-0.5 rounded-full bg-white/15">
                              -1 TU
                            </span>
                          </button>
                        </div>
                      )}
                  </div>
                )}
              </aside>
            )}
          </div>
        </section>
      )}

      {/* Slide-Over Inspector (Academic Rank / Academic Majors / Mobile Specialties) */}
      <SlideOverGrimoire
        open={Boolean(drawerState)}
        onClose={() => setDrawerState(null)}
        title={
          drawerState?.kind === 'milestone'
            ? drawerState.item.milestone.title
            : drawerState?.entry.track.name || ''
        }
        subtitle={
          drawerState?.kind === 'milestone'
            ? `${drawerState.trackName} // ${drawerState.item.milestone.threshold} PT`
            : drawerState
              ? `PROGRESS ${drawerState.entry.progress} / ${drawerState.entry.track.milestoneCap ?? drawerState.entry.effectiveCap ?? 60}`
              : ''
        }
      >
        {drawerState?.kind === 'milestone' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <StatusChip status={drawerState.item.status} />
              <span className="font-mono-stat text-xs font-bold text-[#141716]">
                {drawerState.item.progress} / {drawerState.item.milestone.threshold} PT
              </span>
            </div>

            <p className="text-sm text-[#353b38] leading-relaxed bg-white p-3.5 border border-[#d4d9d2] border-l-3 border-l-[#151817]">
              {drawerState.item.milestone.description}
            </p>

            {renderRewardClaimBox(drawerState.item)}
          </div>
        )}

        {drawerState?.kind === 'track' && (
          <div className="space-y-4">
            <p className="text-xs text-[#4e5552] leading-relaxed bg-white p-3 border border-[#d4d9d2]">
              {drawerState.entry.track.description}
            </p>

            {getActionKeyForCategory(drawerState.entry.track.category) && activeWindow && (
              <WaxSealButton
                variant="obsidian"
                size="md"
                className="w-full"
                onClick={() => {
                  const ak = getActionKeyForCategory(drawerState.entry.track.category);
                  setDrawerState(null);
                  if (ak) onOpenActionModal(ak, drawerState.entry.track.key);
                }}
              >
                <Plus className="w-4 h-4" /> 投入「{drawerState.entry.track.name}」(-1 TU)
              </WaxSealButton>
            )}

            <div className="space-y-3">
              {drawerState.entry.milestones.map((ms) => (
                <div
                  key={ms.milestone.key}
                  className={cn(
                    'p-3.5 border space-y-2 bg-white',
                    ms.status === 'claimable'
                      ? 'border-[#d63a2f]'
                      : ms.status === 'claimed' || ms.status === 'equipped'
                        ? 'border-[#0e8a5f]'
                        : 'border-[#d4d9d2]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono-stat text-xs font-bold text-[#1d5ca8] mr-2">
                        {ms.milestone.threshold}点
                      </span>
                      <span className="font-bold text-sm text-[#141716]">
                        {ms.milestone.title}
                      </span>
                      {ms.milestone.minLevel ? (
                        <span className="font-mono-stat text-[11px] text-[#7c8480] ml-1.5">
                          Lv.{ms.milestone.minLevel}
                        </span>
                      ) : null}
                    </div>
                    <StatusChip status={ms.status} />
                  </div>
                  <p className="text-xs text-[#4e5552] leading-relaxed">
                    {ms.milestone.description}
                  </p>
                  {renderRewardClaimBox(ms)}
                </div>
              ))}
            </div>
          </div>
        )}
      </SlideOverGrimoire>
    </div>
  );
}
