'use client';

import React, { useState } from 'react';
import {
  CheckSquare,
  Gift,
  HeartHandshake,
  Lock,
  Sparkles,
  Square,
  WifiOff,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CampaignWorkspaceDTO, NpcWithStateDTO } from '@/lib/view-models';
import {
  MilestoneConstellation,
  RankSealBadge,
  SlideOverGrimoire,
  WaxSealButton,
} from '@/components/ui/primitives';
import { CharacterPortraitPlate } from '@/components/ui/GameArt';

const NETWORK_S_STEPS = [
  { s: 12, note: '1 点 · 解锁协力' },
  { s: 36, note: '2 点 · 强化 I' },
  { s: 72, note: '3 点/日' },
  { s: 120, note: '4 点 · 强化 II' },
  { s: 180, note: '5 点满额' },
];

export function NpcBondsView({
  workspace,
  onOpenActionModal,
  onToggleStoryEvent,
  onClaimNpcMilestone,
  onInvokeCoop,
  onRecordGift,
}: {
  workspace: CampaignWorkspaceDTO;
  onOpenActionModal: (actionKey?: string, targetId?: string) => void;
  onToggleStoryEvent: (npcId: string, eventKey: string, completed: boolean) => Promise<void>;
  onClaimNpcMilestone: (
    npcId: string,
    milestoneKey: string,
    rewardKey: string,
    option?: string
  ) => Promise<void>;
  onInvokeCoop: (npcId: string, abilityKey: string, useEnhanced: boolean) => Promise<void>;
  onRecordGift: (npcId: string) => Promise<void>;
}) {
  const { npcs, derived, resources, campaign } = workspace;
  const visibleNpcs = npcs.filter((n) => n.visible || campaign.role === 'gm');

  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(
    visibleNpcs[0]?.id || null
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string>('');
  const [rewardChoices, setRewardChoices] = useState<Record<string, string>>({});
  const [optionChoices, setOptionChoices] = useState<Record<string, string>>({});
  const costLabel = (costs: Array<{ resourceKey: string; amount: number }>) => costs.length
    ? costs.map((c) => `${c.amount} ${workspace.rulePack.resources.find((r) => r.key === c.resourceKey)?.name ?? c.resourceKey}`).join(' + ')
    : '无消耗';

  const selectedNpc: NpcWithStateDTO | null =
    visibleNpcs.find((n) => n.id === selectedNpcId) || visibleNpcs[0] || null;

  const socialS = derived['social_network_s']?.value ?? 0;
  const coopTier = derived['coop_points_max']?.activeTier;
  const coopPool = resources.find((r) => r.key === 'coop_points');

  const runAction = async (key: string, fn: () => Promise<void>, okMsg?: string) => {
    setBusy(key);
    setFeedback('');
    try {
      await fn();
      if (okMsg) setFeedback(okMsg);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(null);
    }
  };

  const renderConfidantFolio = (npc: NpcWithStateDTO) => {
    const rankNum = npc.milestones.filter(
      (m) => m.status === 'claimed' || m.status === 'equipped'
    ).length;

    return (
      <div className="space-y-5">
        {/* Dotted-Rule Identity Header (Image 3 Signature!) */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#d4d9d2]">
          <div className="flex items-center gap-4 min-w-0">
            <CharacterPortraitPlate
              name={npc.name}
              level={rankNum}
              badgeLabel={`RANK ${rankNum}`}
              avatarUrl={npc.avatarUrl || npc.portraitUrl}
              size="md"
              accentColor="#d63a2f"
            />

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-xl font-black text-[#141716]">{npc.name}</h2>
                {npc.loreTopic && <RankSealBadge label={npc.loreTopic} tone="social" />}
                {!npc.contactable && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#d63a2f]">
                    <WifiOff className="w-3 h-3" /> 不可联络
                  </span>
                )}
              </div>
              <div className="text-xs text-[#6d7571] mt-0.5">
                {[npc.title, npc.organization].filter(Boolean).join(' · ') || '玛甘比成员'}
              </div>
              {npc.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {npc.tags.map((t) => (
                    <span
                      key={t}
                      className="text-[10px] font-semibold px-1.5 py-0.5 bg-[#eef0ec] border border-[#d4d9d2] text-[#4e5552]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <WaxSealButton
            variant="ghost"
            size="sm"
            disabled={npc.giftUsedThisVolume || busy === 'gift'}
            onClick={() =>
              runAction(
                'gift',
                () => onRecordGift(npc.id),
                '已记录本卷礼物加值（不增加关系进度）'
              )
            }
          >
            <Gift className="w-3.5 h-3.5 text-[#d63a2f]" />
            {npc.giftUsedThisVolume ? '本卷已赠礼' : '记录赠礼 +1'}
          </WaxSealButton>
        </div>

        {npc.bio && (
          <p className="text-xs text-[#353b38] leading-relaxed bg-[#f5f6f3] p-3.5 border-l-3 border-[#d63a2f]">
            {npc.bio}
          </p>
        )}

        {feedback && (
          <div className="text-xs px-3.5 py-2.5 bg-[#fdf2df] border-l-3 border-[#d9820b] text-[#9b5904] font-bold">
            {feedback}
          </div>
        )}

        {/* Bond Progress Scale */}
        <div className="ak-drafting border border-[#d4d9d2] p-4">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-mono-stat font-bold text-[#141716]">
              BOND TRACK // 关系阶位与本卷上限
            </span>
            <span className="font-mono-stat text-[#d63a2f] font-bold">
              {npc.progress} / {npc.track.maxProgress ?? '∞'}
              {npc.effectiveCap && npc.effectiveCap < (npc.track.maxProgress || 60)
                ? `（本卷上限 ${npc.effectiveCap}）`
                : ''}
            </span>
          </div>
          <MilestoneConstellation
            progress={npc.progress}
            maxDisplay={npc.track.maxProgress || 60}
            chapterCap={npc.effectiveCap}
            accentColor="#d63a2f"
            milestones={npc.milestones}
          />
        </div>

        {/* Coop Abilities Deck */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-bold text-[#141716] shrink-0">
              协力能力卡
            </span>
            <div className="ak-dot-rule flex-1" />
            <span className="font-mono-stat text-xs font-bold text-[#4e5552] shrink-0">
              TODAY {npc.dailyCoopCallsUsed}/{npc.dailyCoopCallsMax ?? '∞'}
            </span>
          </div>

          <div className="space-y-2.5">
            {npc.abilities.map((ab) => {
              return (
                <div
                  key={ab.key}
                  className={cn(
                    'p-3.5 border space-y-2',
                    ab.unlocked
                      ? 'bg-white border-[#151817] border-l-4 border-l-[#d63a2f]'
                      : 'bg-[#f5f6f3] border-[#d4d9d2] opacity-80'
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#141716]">{ab.name}</span>
                        <span className="font-mono-stat text-[10px] font-bold px-1.5 py-0.5 bg-[#151817] text-white">
                          {({ basic: '基本协力', advanced: '进阶协力', signature: '签名协力', feature: '自定义能力', passive: '被动能力' } as Record<string, string>)[ab.tier] ?? '自定义能力'}
                        </span>
                        {ab.actionCost && (
                          <span className="font-mono-stat text-[11px] text-[#6d7571]">
                            {ab.actionCost}
                          </span>
                        )}
                      </div>
                    </div>

                    {ab.unlocked ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <WaxSealButton
                          variant="obsidian"
                          size="sm"
                          disabled={!ab.canInvoke || busy !== null}
                          title={ab.unavailableReason}
                          onClick={() =>
                            runAction(
                              `coop-${ab.key}`,
                              () => onInvokeCoop(npc.id, ab.key, false),
                              `已调用「${ab.name}」（${costLabel(ab.resourceCosts)}）`
                            )
                          }
                        >
                          <Zap className="w-3 h-3 text-[#f0b44c]" />
                          调用（{costLabel(ab.resourceCosts)}）
                        </WaxSealButton>
                        {ab.enhancementLevel > 0 && (
                          <WaxSealButton
                            variant="seal"
                            size="sm"
                            disabled={!ab.canInvokeEnhanced || busy !== null}
                            title={ab.enhancedUnavailableReason}
                            onClick={() =>
                              runAction(
                                `coop-enh-${ab.key}`,
                                () => onInvokeCoop(npc.id, ab.key, true),
                                `已调用强化 ${ab.enhancementLevel === 2 ? 'II' : 'I'}「${ab.name}」（${costLabel(ab.enhancedResourceCosts ?? [])}）`
                              )
                            }
                          >
                            强化{ab.enhancementLevel === 2 ? 'II' : 'I'}（{costLabel(ab.enhancedResourceCosts ?? [])}）
                          </WaxSealButton>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7c8480] shrink-0">
                        <Lock className="w-3 h-3" /> {ab.unlockHint || '未解锁'}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#4e5552] leading-relaxed">{ab.description}</p>
                  {ab.dailyLimit != null && <p className="text-xs text-[#6d7571]">本能力今日调用：{ab.abilityUsed}/{ab.dailyLimit}</p>}
                  {ab.unlocked && !ab.canInvoke && <p className="text-xs text-[#9b5904]">{ab.unavailableReason}</p>}
                  {ab.enhancedTier1Desc && (
                    <div className="text-[11px] text-[#9b5904] bg-[#fdf2df] border-l-2 border-[#d9820b] px-2.5 py-1.5">
                      {ab.enhancementLevel >= 2 && ab.enhancedTier2Desc
                        ? ab.enhancedTier2Desc
                        : ab.enhancedTier1Desc}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Personal Story Events */}
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-bold text-[#141716] shrink-0">
              个人剧情事件与五阶解锁
            </span>
            <div className="ak-dot-rule flex-1" />
          </div>

          <div className="divide-y divide-[#dde2dc] border border-[#d4d9d2] bg-white">
            {npc.milestones.map((ms) => {
              const ev = npc.events.find(
                (e) => e.eventKey === ms.milestone.requiresStoryEventKey
              );
              const choiceKey = `${npc.id}:${ms.milestone.key}`;
              const reward = ms.milestone.rewards.find((r) => r.key === rewardChoices[choiceKey]) ?? ms.milestone.rewards[0];
              const choiceEffect = reward?.effects.find((effect) => effect.type === 'GRANT_CHOICE');
              const optionKey = `${choiceKey}:${reward?.key}`;
              const historicalGrant = workspace.grants.find((g) => g.trackKey === `npc:${npc.id}` && g.milestoneKey === ms.milestone.key && (g.status === 'claimed' || g.status === 'equipped'));
              return (
                <div key={ms.milestone.key} className="p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-xs sm:text-sm text-[#141716]">
                        {ms.milestone.title}
                      </span>
                      <span className="font-mono-stat text-[11px] text-[#7c8480] ml-2">
                        {ms.milestone.threshold} PT
                        {ms.milestone.minLevel ? ` · LV.${ms.milestone.minLevel}` : ''}
                      </span>
                    </div>
                    {ms.status === 'claimable' && reward && (
                      <WaxSealButton
                        variant="seal"
                        size="sm"
                        disabled={busy !== null || Boolean(choiceEffect?.options?.length && !optionChoices[optionKey])}
                        onClick={() =>
                          runAction(
                            ms.milestone.key,
                            () =>
                              onClaimNpcMilestone(
                                npc.id,
                                ms.milestone.key,
                                reward.key,
                                optionChoices[optionKey] || (choiceEffect?.choiceGroup === 'npc_theme_lore' ? npc.loreTopic : undefined)
                              ),
                            `已解锁 ${ms.milestone.title}`
                          )
                        }
                      >
                        <Sparkles className="w-3 h-3" /> 领取
                      </WaxSealButton>
                    )}
                  </div>

                  <div className="text-xs text-[#4e5552]">{ms.milestone.description}</div>
                  {ms.status === 'claimable' && ms.milestone.rewards.length > 1 && <label className="block text-xs space-y-1">选择一项节点奖励
                    <select className="w-full ak-input px-2 py-1.5" value={reward?.key ?? ''} onChange={(e) => setRewardChoices((prev) => ({ ...prev, [choiceKey]: e.target.value }))}>
                      {ms.milestone.rewards.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
                    </select>
                  </label>}
                  {historicalGrant ? <p className="text-xs text-[#6d7571]">已领取：{historicalGrant.rewardName}{historicalGrant.legacyRuleVersion ? '（历史配置，奖励效果按领取时记录保留）' : ''}</p>
                    : reward && <p className="text-xs text-[#6d7571]">{reward.name}：{reward.description}</p>}
                  {ms.unmetReasons.length > 0 && <p className="text-xs text-[#9b5904]">{ms.unmetReasons.join('；')}</p>}

                  {ev && (
                    <button
                      type="button"
                      disabled={busy === `ev-${ev.eventKey}`}
                      onClick={() =>
                        runAction(`ev-${ev.eventKey}`, () =>
                          onToggleStoryEvent(npc.id, ev.eventKey, !ev.completedForCharacter)
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0e8a5f] hover:underline cursor-pointer"
                    >
                      {ev.completedForCharacter ? (
                        <CheckSquare className="w-3.5 h-3.5 text-[#0e8a5f]" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-[#7c8480]" />
                      )}
                      <span>
                        剧情事件「{ev.title.replace(`${npc.name} · `, '')}」
                        {ev.completedForCharacter ? '（已完成）' : '（点击标记完成）'}
                      </span>
                    </button>
                  )}

                  {ms.status === 'claimable' && choiceEffect && (choiceEffect.options?.length ? (
                    <select aria-label="选择奖励内容" className="w-full ak-input px-2.5 py-1.5 text-xs" value={optionChoices[optionKey] ?? ''} onChange={(e) => setOptionChoices((prev) => ({ ...prev, [optionKey]: e.target.value }))}>
                      <option value="">请选择奖励内容</option>{choiceEffect.options.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  ) : <input value={optionChoices[optionKey] ?? ''} onChange={(e) => setOptionChoices((prev) => ({ ...prev, [optionKey]: e.target.value }))}
                    placeholder={choiceEffect.choiceGroup === 'npc_theme_lore' ? `登记主题 Lore（默认：${npc.loreTopic || '自定义 Lore'}）` : choiceEffect.description}
                    className="w-full ak-input px-2.5 py-1.5 text-xs" />)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Top Network S Resonance Slab (Matte-Black Header + 5 Threshold Blocks) */}
      <section className="ak-slab overflow-hidden">
        <div className="bg-[#151817] text-white px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden">
          <div className="pointer-events-none absolute top-0 right-0 w-40 h-full ak-halftone-light opacity-40" />
          <div className="relative">
            <div className="flex items-center gap-2">
              <span className="bg-[#d63a2f] text-white font-mono-stat text-[10px] font-bold px-2 py-0.5">
                CONFIDANT NETWORK
              </span>
              <span className="text-xs text-[#9aa39e]">玛甘比人际羁绊网络</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black text-white mt-1">
              人际羁绊与协力
            </h1>
            <p className="text-xs text-[#aeb6b1] mt-1">
              {coopTier?.description ||
                '与学院 NPC 交往累积人际网络总值 S，解锁每日协力点与基本协力强化。'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative">
            <div className="bg-[#232826] border-l-3 border-l-[#d63a2f] px-4 py-2 text-center">
              <div className="font-mono-stat text-[10px] text-[#9aa39e]">NETWORK S</div>
              <div className="font-condensed text-3xl font-bold text-white leading-tight">
                {socialS}
              </div>
            </div>
            <div className="bg-[#232826] border-l-3 border-l-[#d9820b] px-4 py-2 text-center">
              <div className="font-mono-stat text-[10px] text-[#9aa39e]">COOP POINTS</div>
              <div className="font-condensed text-3xl font-bold text-[#42c997] leading-tight">
                {coopPool ? `${coopPool.current}/${coopPool.max}` : '0/0'}
              </div>
            </div>
          </div>
        </div>

        {/* 5 Network S Tier Scale */}
        <div className="px-5 py-3 bg-[#f5f6f3] grid grid-cols-2 sm:grid-cols-5 gap-2 border-t border-[#d4d9d2]">
          {NETWORK_S_STEPS.map((step) => {
            const unlocked = socialS >= step.s;
            return (
              <div
                key={step.s}
                className={cn(
                  'px-2.5 py-1.5 border text-xs flex items-center justify-between gap-1',
                  unlocked
                    ? 'bg-[#151817] border-[#151817] text-white'
                    : 'bg-white border-[#d4d9d2] text-[#6d7571]'
                )}
              >
                <span className="font-mono-stat font-bold">S≥{step.s}</span>
                <span className="text-[11px] truncate">{step.note}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Master-Detail Confidant Split (Directly Inspired by Image 3!) */}
      {visibleNpcs.length === 0 ? (
        <div className="ak-slab ak-drafting text-center py-14 px-6 space-y-2">
          <HeartHandshake className="w-9 h-9 text-[#d63a2f] mx-auto" />
          <div className="font-display font-bold text-xl text-[#141716]">
            尚未录入校园 NPC
          </div>
          <p className="text-xs text-[#6d7571]">
            GM 可在「GM 工坊 → NPC 工坊」中从 A–F 协力模板或自定义轨道创建任意数量的 NPC。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT 5 COLS: Image-3 Style Circular Portrait Roster with Giant Editorial Fractions */}
          <div className="lg:col-span-5 ak-slab divide-y divide-[#dde2dc] overflow-hidden">
            {visibleNpcs.map((npc) => {
              const rankNum = npc.milestones.filter(
                (m) => m.status === 'claimed' || m.status === 'equipped'
              ).length;
              const isMaxed = rankNum >= npc.milestones.length && npc.milestones.length > 0;
              const claimable = npc.milestones.some((m) => m.status === 'claimable');
              const pct = Math.min(
                100,
                Math.round((npc.progress / (npc.track.maxProgress || 60)) * 100)
              );
              const isSelected = selectedNpc?.id === npc.id;

              return (
                <div
                  key={npc.id}
                  onClick={() => {
                    setSelectedNpcId(npc.id);
                    setFeedback('');
                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                      setMobileDrawerOpen(true);
                    }
                  }}
                  className={cn(
                    'p-4 space-y-3 transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-[#f5f6f3] lg:border-l-4 lg:border-l-[#d63a2f]'
                      : 'bg-white hover:bg-[#f5f6f3]/70',
                    !npc.visible && 'opacity-65'
                  )}
                >
                  <div className="flex items-center gap-3.5">
                    <CharacterPortraitPlate
                      name={npc.name}
                      level={rankNum}
                      avatarUrl={npc.avatarUrl || npc.portraitUrl}
                      size="sm"
                      accentColor={isMaxed ? '#0e8a5f' : '#d63a2f'}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display font-bold text-base text-[#141716] truncate">
                          {npc.name}
                        </h3>
                        {/* Giant Image-3 Serif Fraction / COMPLETED Stamp */}
                        {isMaxed ? (
                          <span className="font-editorial text-xs font-bold tracking-widest line-through text-[#0e8a5f] shrink-0">
                            COMPLETED
                          </span>
                        ) : (
                          <span className="font-editorial text-2xl font-bold text-[#141716] leading-none shrink-0">
                            {rankNum}
                            <span className="text-xs font-mono-stat text-[#7c8480]">
                              /{npc.milestones.length}
                            </span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-[#6d7571] truncate">
                          {[npc.title, npc.organization].filter(Boolean).join(' · ') || '玛甘比成员'}
                        </span>
                        {claimable && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 bg-[#d63a2f] text-white shrink-0">
                            可升阶
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bond Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono-stat">
                      <span className="font-bold text-[#353b38]">
                        羁绊 {npc.progress}/{npc.track.maxProgress ?? '∞'}
                        {npc.effectiveCap && npc.effectiveCap < (npc.track.maxProgress || 60)
                          ? `（本卷上限 ${npc.effectiveCap}）`
                          : ''}
                      </span>
                      <span className="text-[11px] text-[#6d7571]">
                        COOP {npc.dailyCoopCallsUsed}/{npc.dailyCoopCallsMax}
                      </span>
                    </div>
                    <div className="h-1.5 bg-[#e2e6e0] overflow-hidden">
                      <div
                        className="h-full bg-[#d63a2f] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="min-w-0">
                      {npc.loreTopic && <RankSealBadge label={npc.loreTopic} tone="social" />}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNpcId(npc.id);
                          setFeedback('');
                          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                            setMobileDrawerOpen(true);
                          }
                        }}
                        className="text-xs font-bold text-[#1d5ca8] hover:underline lg:hidden cursor-pointer"
                      >
                        查看档案
                      </button>
                      {npc.contactable && workspace.activeWindow && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenActionModal('social_bond', npc.id);
                          }}
                          className="px-3 py-1 bg-[#151817] hover:bg-[#d63a2f] text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          + 交往
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* RIGHT 7 COLS: Open Confidant Specification Sheet (Desktop) */}
          {selectedNpc && (
            <section className="hidden lg:block lg:col-span-7 ak-slab p-5">
              {renderConfidantFolio(selectedNpc)}
            </section>
          )}
        </div>
      )}

      {/* Mobile Slide-Over Confidant Folio */}
      <SlideOverGrimoire
        open={mobileDrawerOpen && Boolean(selectedNpc)}
        onClose={() => setMobileDrawerOpen(false)}
        title={selectedNpc?.name || ''}
        subtitle={
          selectedNpc
            ? [selectedNpc.title, selectedNpc.organization].filter(Boolean).join(' · ') || 'CONFIDANT'
            : ''
        }
      >
        {selectedNpc && renderConfidantFolio(selectedNpc)}
      </SlideOverGrimoire>
    </div>
  );
}
