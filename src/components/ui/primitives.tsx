'use client';

import React from 'react';
import { Check, Clock, Lock, ShieldAlert, Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EvaluatedMilestone, RewardLifecycleStatus } from '@/engine/types';

export function GrimoirePanel({
  children,
  className,
  dark = false,
  noPadding = false,
}: {
  children: React.ReactNode;
  className?: string;
  dark?: boolean;
  noPadding?: boolean;
}) {
  return (
    <div
      className={cn(
        dark ? 'ak-slab-dark' : 'ak-slab',
        'transition-colors duration-150',
        !noPadding && 'p-4 sm:p-5',
        className
      )}
    >
      {children}
    </div>
  );
}

export function WaxSealButton({
  children,
  variant = 'seal',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'seal' | 'gold' | 'canopy' | 'ghost' | 'danger' | 'obsidian';
  size?: 'sm' | 'md' | 'lg';
}) {
  const styles = {
    seal: 'bg-[#d63a2f] hover:bg-[#b92d23] text-white border border-[#b92d23] shadow-xs',
    gold: 'bg-[#d9820b] hover:bg-[#bd6f07] text-white border border-[#bd6f07] shadow-xs',
    canopy:
      'bg-[#0e8a5f] hover:bg-[#0a714d] text-white border border-[#0a714d] shadow-xs',
    obsidian:
      'bg-[#151817] hover:bg-[#2a302d] text-white border border-[#151817] shadow-xs',
    ghost:
      'bg-white hover:bg-[#eef0ec] text-[#141716] border border-[#bfc6bf]',
    danger:
      'bg-[#b91c1c] hover:bg-[#991b1b] text-white border border-[#991b1b]',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs gap-1.5',
    md: 'px-3.5 py-2 text-xs sm:text-sm gap-1.5',
    lg: 'px-4 py-2.5 text-sm font-bold gap-2',
  };

  return (
    <button
      {...props}
      className={cn(
        'rounded-[2px] inline-flex items-center justify-center font-semibold tracking-wide transition-colors duration-150 active:translate-y-px disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer',
        styles[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
}

/**
 * Arknights Precision Block Quota Meter — crisp rectangular pip gauge
 */
export function SunBeadMeter({
  remaining,
  total,
  size = 'md',
  onDark = false,
}: {
  remaining: number;
  total: number;
  size?: 'sm' | 'md';
  onDark?: boolean;
}) {
  const pipCount = Math.min(Math.max(total, 0), 12);
  const pipSize = size === 'sm' ? 'w-2.5 h-2' : 'w-3 h-2.5';

  return (
    <div className="inline-flex items-center gap-2">
      <div
        className="flex items-center gap-1"
        aria-label={`剩余 ${remaining}/${total} 时间单位`}
      >
        {Array.from({ length: pipCount }).map((_, idx) => {
          const filled = idx < remaining;
          return (
            <span
              key={idx}
              className={cn(
                pipSize,
                'border transition-colors',
                filled
                  ? onDark
                    ? 'bg-[#0e8a5f] border-[#42c997]'
                    : 'bg-[#151817] border-[#151817]'
                  : onDark
                    ? 'bg-transparent border-[#47524e]'
                    : 'bg-transparent border-[#c4cbc4]'
              )}
            />
          );
        })}
      </div>
      <span
        className={cn(
          'font-mono-stat text-xs font-bold',
          onDark ? 'text-white' : 'text-[#141716]'
        )}
      >
        {remaining}
        <span className={cn('font-normal', onDark ? 'text-[#8c9691]' : 'text-[#7c8480]')}>
          /{total}
        </span>
      </span>
    </div>
  );
}

export function RankSealBadge({
  label,
  sublabel,
  tone = 'gold',
}: {
  label: string;
  sublabel?: string;
  tone?: 'gold' | 'academic' | 'social' | 'extra' | 'research';
}) {
  const toneMap = {
    gold: 'bg-[#fdf2df] text-[#9b5904] border-[#eccb96]',
    academic: 'bg-[#e6effa] text-[#174b8a] border-[#b7d0ee]',
    social: 'bg-[#fceae8] text-[#ad2920] border-[#efb9b5]',
    extra: 'bg-[#e4f4ee] text-[#096746] border-[#aadbc8]',
    research: 'bg-[#f2eafb] text-[#552d82] border-[#d3bced]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold border rounded-[2px]',
        toneMap[tone]
      )}
    >
      <span>{label}</span>
      {sublabel && (
        <span className="opacity-75 font-mono-stat text-[10px]">{sublabel}</span>
      )}
    </span>
  );
}

/**
 * Arknights High-Contrast Status Stamp (inspired by Image 4's crisp stamps & checkmarks)
 */
export function StatusChip({ status }: { status: RewardLifecycleStatus }) {
  const map: Record<RewardLifecycleStatus, { label: string; cls: string }> = {
    locked: {
      label: '未达进度',
      cls: 'bg-[#eef0ec] text-[#6d7571] border-[#d0d6cf]',
    },
    progress_met_condition_unmet: {
      label: '待满前置',
      cls: 'bg-[#fdf2df] text-[#9b5904] border-[#e7be79]',
    },
    claimable: {
      label: '可领取',
      cls: 'bg-[#d63a2f] text-white border-[#b92d23]',
    },
    pending_approval: {
      label: '待审批',
      cls: 'bg-[#6d3fa0] text-white border-[#572f85]',
    },
    claimed: {
      label: '已领取',
      cls: 'bg-[#151817] text-white border-[#151817]',
    },
    equipped: {
      label: '已安装',
      cls: 'bg-[#0e8a5f] text-white border-[#0a714d]',
    },
    revoked: {
      label: '已撤销',
      cls: 'bg-[#fceae8] text-[#b91c1c] border-[#efb9b5]',
    },
  };
  const cfg = map[status];
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 text-[11px] font-bold border rounded-[2px] tracking-wide',
        cfg.cls
      )}
    >
      {cfg.label}
    </span>
  );
}

/**
 * Arknights Connected Hex/Circle Node Rail (directly echoing Image 1's clean node connectors)
 */
export function MilestoneConstellation({
  progress,
  maxDisplay,
  chapterCap,
  accentColor = '#1d5ca8',
  milestones,
  selectedMilestoneKey,
  onSelectMilestone,
  compact = false,
}: {
  progress: number;
  maxDisplay: number;
  chapterCap?: number | null;
  accentColor?: string;
  milestones: EvaluatedMilestone[];
  selectedMilestoneKey?: string;
  onSelectMilestone?: (ms: EvaluatedMilestone) => void;
  compact?: boolean;
}) {
  const safeMax = Math.max(maxDisplay, ...milestones.map((m) => m.milestone.threshold), 1);
  const fillPct = Math.min(100, Math.round((progress / safeMax) * 100));
  const capPct =
    chapterCap != null && chapterCap < safeMax
      ? Math.min(100, Math.round((chapterCap / safeMax) * 100))
      : null;

  return (
    <div className={cn(compact ? 'pt-1 pb-0.5 px-2.5' : 'pt-2 pb-1 px-3')}>
      <div className={cn('relative flex items-center', compact ? 'h-7' : 'h-9')}>
        {/* Precision track rail */}
        <div className="w-full h-1.5 bg-[#dfe3dd] overflow-hidden relative">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${fillPct}%`,
              backgroundColor: accentColor,
            }}
          />
          {capPct != null && (
            <div
              className="absolute top-0 bottom-0 right-0 bg-[repeating-linear-gradient(-45deg,rgba(214,58,47,0.22),rgba(214,58,47,0.22)_4px,transparent_4px,transparent_8px)] border-l-2 border-[#d63a2f]"
              style={{ left: `${capPct}%` }}
              title={`本卷上限：${chapterCap}`}
            />
          )}
        </div>

        {/* Crisp Technical Reticle Nodes */}
        {milestones.map((item) => {
          const leftPct = Math.min(100, (item.milestone.threshold / safeMax) * 100);
          const isClaimed = item.status === 'claimed' || item.status === 'equipped';
          const isClaimable = item.status === 'claimable';
          const isWaiting = item.status === 'progress_met_condition_unmet';
          const isPending = item.status === 'pending_approval';
          const isSelected = selectedMilestoneKey === item.milestone.key;

          return (
            <button
              key={item.milestone.key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectMilestone?.(item);
              }}
              style={{ left: `${leftPct}%` }}
              title={`${item.milestone.title}（${item.milestone.threshold} 点）`}
              className="absolute -translate-x-1/2 w-7 h-7 flex items-center justify-center cursor-pointer group focus:outline-none"
            >
              <span
                className={cn(
                  'rounded-full flex items-center justify-center border-2 transition-transform duration-150 group-hover:scale-115',
                  compact ? 'w-4 h-4' : 'w-5 h-5',
                  isSelected && 'ring-2 ring-[#151817] ring-offset-2 ring-offset-white',
                  isClaimed && 'bg-[#151817] border-[#151817] text-white',
                  isClaimable &&
                    'bg-[#d63a2f] border-white text-white animate-seal-pulse',
                  isWaiting && 'bg-[#fdf2df] border-[#d9820b] text-[#9b5904]',
                  isPending && 'bg-[#6d3fa0] border-white text-white',
                  item.status === 'locked' &&
                    'bg-white border-[#9fa7a2] text-[#7c8480] group-hover:border-[#151817]',
                  item.status === 'revoked' && 'bg-[#fceae8] border-[#d63a2f] text-[#d63a2f]'
                )}
              >
                {isClaimed ? (
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                ) : isClaimable ? (
                  <Sparkles className="w-2.5 h-2.5" />
                ) : isPending ? (
                  <Clock className="w-2.5 h-2.5" />
                ) : isWaiting ? (
                  <ShieldAlert className="w-2.5 h-2.5" />
                ) : (
                  <Lock className="w-2 h-2 opacity-65" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="relative h-4 mt-0.5">
        {milestones.map((item) => {
          const leftPct = Math.min(100, (item.milestone.threshold / safeMax) * 100);
          const reached = progress >= item.milestone.threshold;
          return (
            <button
              key={item.milestone.key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectMilestone?.(item);
              }}
              style={{ left: `${leftPct}%` }}
              className={cn(
                'absolute -translate-x-1/2 font-mono-stat text-[10px] font-bold cursor-pointer transition-colors',
                reached ? 'text-[#141716]' : 'text-[#878f8b] hover:text-[#141716]'
              )}
            >
              {item.milestone.threshold}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SlideOverGrimoire({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#151817]/45 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-lg bg-white border-l-2 border-[#151817] shadow-2xl h-full flex flex-col animate-slide-in-right">
        <div className="bg-[#151817] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div>
            {subtitle && (
              <div className="font-mono-stat text-[11px] uppercase tracking-wider text-[#42c997]">
                {subtitle}
              </div>
            )}
            <h3 className="font-display text-xl font-bold text-white mt-0.5">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1.5 text-[#a4ada7] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="mg-branch-ribbon shrink-0" />
        <div className="flex-1 overflow-y-auto p-5 text-[#141716] bg-[#f8f9f7]">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ModalFolio({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[#151817]/50 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative z-10 w-full bg-white border-2 border-[#151817] shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden animate-fade-up',
          wide ? 'max-w-3xl' : 'max-w-xl'
        )}
      >
        <div className="bg-[#151817] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div>
            {subtitle && (
              <div className="font-mono-stat text-[11px] text-[#42c997]">{subtitle}</div>
            )}
            <h3 className="font-display text-xl font-bold text-white mt-0.5">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1.5 text-[#a4ada7] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="mg-branch-ribbon shrink-0" />
        <div className="overflow-y-auto p-5 text-[#141716] bg-[#f8f9f7]">{children}</div>
      </div>
    </div>
  );
}
