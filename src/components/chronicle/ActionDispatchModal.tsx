'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Compass,
  FlaskConical,
  Hammer,
  HeartHandshake,
  RefreshCw,
  ScrollText,
  Sparkles,
} from 'lucide-react';
import { cn, randomClientKey } from '@/lib/utils';
import type { CampaignWorkspaceDTO } from '@/lib/view-models';
import { ModalFolio, SunBeadMeter, WaxSealButton } from '@/components/ui/primitives';

const ACTION_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  BookOpen,
  FlaskConical,
  HeartHandshake,
  Compass,
  Hammer,
  RefreshCw,
  ScrollText,
};

export function ActionDispatchModal({
  open,
  onClose,
  workspace,
  preselectedActionKey,
  preselectedTargetId,
  onCommit,
}: {
  open: boolean;
  onClose: () => void;
  workspace: CampaignWorkspaceDTO;
  preselectedActionKey?: string;
  preselectedTargetId?: string;
  onCommit: (payload: {
    characterId: string;
    timeWindowId: string;
    actionKey: string;
    targetId?: string;
    note: string;
    idempotencyKey: string;
  }) => Promise<void>;
}) {
  const { rulePack, activeCharacter, activeWindow, tracks, npcs, researchProjects } =
    workspace;

  const [selectedActionKey, setSelectedActionKey] = useState(
    preselectedActionKey || rulePack.actions[0]?.key || ''
  );
  const [targetId, setTargetId] = useState(preselectedTargetId || '');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setSelectedActionKey(preselectedActionKey || rulePack.actions[0]?.key || '');
      setTargetId(preselectedTargetId || '');
      setNote('');
      setError('');
    }
  }, [open, preselectedActionKey, preselectedTargetId, rulePack.actions]);

  const action = rulePack.actions.find((a) => a.key === selectedActionKey);
  const progressGain = useMemo(() => {
    if (!action) return 0;
    if (typeof action.fixedProgress === 'number') return action.fixedProgress;
    if (action.progressAmountVar) {
      const val = rulePack.variables[action.progressAmountVar];
      if (typeof val === 'number') return val;
    }
    return 0;
  }, [action, rulePack.variables]);

  const targetOptions = useMemo(() => {
    if (!action) return [];
    if (action.targetType === 'track_category') {
      return tracks
        .filter((t) => !action.targetCategory || t.track.category === action.targetCategory)
        .map((t) => ({
          id: t.track.key,
          label: t.track.name,
          meta: `${t.progress}${t.effectiveCap ? `/${t.effectiveCap}` : ''} → ${t.progress + progressGain}`,
          disabled: t.effectiveCap != null && t.progress >= t.effectiveCap,
        }));
    }
    if (action.targetType === 'npc') {
      return npcs
        .filter((n) => n.visible)
        .map((n) => {
          const capped = n.effectiveCap != null && n.progress >= n.effectiveCap;
          const winLimit =
            action.perTargetWindowLimit != null &&
            n.windowInteractionsUsed >= action.perTargetWindowLimit;
          const disabled = !n.contactable || capped || winLimit;
          const reason = !n.contactable
            ? '不可联络'
            : capped
              ? `已达本卷上限 ${n.effectiveCap}`
              : winLimit
                ? `本窗口已达 ${action.perTargetWindowLimit} 次`
                : `${n.progress} → ${Math.min(n.progress + progressGain, n.effectiveCap ?? 999)} · 窗口 ${n.windowInteractionsUsed}/${action.perTargetWindowLimit ?? '∞'}`;
          return { id: n.id, label: n.name, meta: reason, disabled };
        });
    }
    if (action.targetType === 'research_project') {
      return researchProjects
        .filter((p) => p.status === 'active')
        .map((p) => ({
          id: p.id,
          label: `${p.name} (${p.branchName})`,
          meta: `项目 ${p.currentProgress}/${p.targetProgress} → ${Math.min(p.currentProgress + progressGain, p.targetProgress)} · 专业 +${progressGain}`,
          disabled: p.currentProgress >= p.targetProgress,
        }));
    }
    return [];
  }, [action, tracks, npcs, researchProjects, progressGain]);

  React.useEffect(() => {
    if (targetOptions.length > 0 && !targetOptions.some((o) => o.id === targetId)) {
      const firstValid = targetOptions.find((o) => !o.disabled);
      setTargetId(firstValid?.id || '');
    }
  }, [targetOptions, targetId]);

  if (!activeCharacter || !activeWindow) return null;

  const needsTarget =
    action && ['track_category', 'npc', 'research_project'].includes(action.targetType);
  const insufficientTime =
    !action || activeWindow.remainingByCharacter < action.timeCost;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!action || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await onCommit({
        characterId: activeCharacter.id,
        timeWindowId: activeWindow.id,
        actionKey: action.key,
        targetId: needsTarget ? targetId : undefined,
        note: note.trim(),
        idempotencyKey: randomClientKey(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '行动执行失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFolio
      open={open}
      onClose={onClose}
      title="执行校园行动"
      subtitle={`${activeCharacter.name} // VOL.${String(activeWindow.volumeNumber).padStart(2, '0')} ${activeWindow.name}`}
      wide
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between bg-white px-4 py-2.5 border border-[#d4d9d2]">
          <span className="font-mono-stat text-xs font-bold text-[#4e5552]">
            TIME QUOTA // 当前窗口剩余单位
          </span>
          <SunBeadMeter
            remaining={activeWindow.remainingByCharacter}
            total={activeWindow.quotaUnits}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {rulePack.actions.map((act) => {
            const Icon = (act.icon && ACTION_ICONS[act.icon]) || Sparkles;
            const active = act.key === selectedActionKey;
            return (
              <button
                key={act.key}
                type="button"
                onClick={() => {
                  setSelectedActionKey(act.key);
                  setTargetId('');
                  setError('');
                }}
                className={cn(
                  'text-left p-3 border transition-colors cursor-pointer',
                  active
                    ? 'bg-[#151817] text-white border-[#151817] border-l-4 border-l-[#0e8a5f]'
                    : 'bg-white text-[#141716] border-[#d4d9d2] hover:border-[#151817]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon
                    className={cn('w-4 h-4', active ? 'text-[#42c997]' : 'text-[#0e8a5f]')}
                  />
                  <span
                    className={cn(
                      'font-mono-stat text-[11px] font-bold',
                      active ? 'text-[#f0b44c]' : 'text-[#7c8480]'
                    )}
                  >
                    -{act.timeCost} TU
                  </span>
                </div>
                <div className="font-bold text-sm mt-1.5">{act.name}</div>
              </button>
            );
          })}
        </div>

        {action && (
          <div className="text-xs text-[#4e5552] bg-white px-3.5 py-2.5 border border-[#d4d9d2] border-l-3 border-l-[#0e8a5f]">
            {action.description}
          </div>
        )}

        {needsTarget && (
          <div className="space-y-2">
            <label className="block font-mono-stat text-xs font-bold text-[#141716]">
              TARGET // 选择投入目标
            </label>
            {targetOptions.length === 0 ? (
              <div className="text-xs text-[#ad2920] bg-[#fceae8] border border-[#efb9b5] px-3 py-2.5">
                当前没有可用的合法目标（例如：尚未创建可联络 NPC 或进行中的研究项目）。
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                {targetOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => setTargetId(opt.id)}
                    className={cn(
                      'text-left px-3 py-2 border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                      targetId === opt.id
                        ? 'bg-[#e4f4ee] border-[#0e8a5f] border-l-4 text-[#141716]'
                        : 'bg-white border-[#d4d9d2] text-[#141716] hover:border-[#151817]'
                    )}
                  >
                    <div className="text-sm font-bold">{opt.label}</div>
                    <div className="text-[11px] font-mono-stat text-[#4e5552] mt-0.5">
                      {opt.meta}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-[#4e5552] mb-1">
            行动纪要（可选）
          </label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="例如：在抄写馆与导师研讨仪式回路 / 采购炼金素材..."
            className="w-full ak-input px-3 py-2 text-sm"
          />
        </div>

        {error && (
          <div className="flex items-center gap-2 text-xs text-[#ad2920] bg-[#fceae8] border border-[#efb9b5] px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#d4d9d2]">
          <WaxSealButton type="button" variant="ghost" onClick={onClose}>
            取消
          </WaxSealButton>
          <WaxSealButton
            type="submit"
            variant="seal"
            size="lg"
            disabled={submitting || insufficientTime || (Boolean(needsTarget) && !targetId)}
            data-testid="commit-action-btn"
          >
            <Sparkles className="w-4 h-4" />
            {submitting ? '结算中...' : `确认投入 (-${action?.timeCost ?? 1} TU)`}
          </WaxSealButton>
        </div>
      </form>
    </ModalFolio>
  );
}
