'use client';

import React, { useState } from 'react';
import { History, Play, ShieldCheck, Split, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ActionRecordDTO, CampaignWorkspaceDTO } from '@/lib/view-models';
import { ModalFolio, SunBeadMeter, WaxSealButton } from '@/components/ui/primitives';

export function CalendarChronicleView({
  workspace,
  onActivateWindow,
  onSplitVacation,
  onCorrectAction,
}: {
  workspace: CampaignWorkspaceDTO;
  onActivateWindow: (windowId: string) => Promise<void>;
  onSplitVacation: (windowId: string) => Promise<void>;
  onCorrectAction: (actionId: string, reason: string) => Promise<void>;
}) {
  const { windows, recentActions, rulePack, campaign, activeWindow } = workspace;
  const isGm = campaign.role === 'gm';

  const volumes = Array.from(new Set(windows.map((w) => w.volumeNumber))).sort(
    (a, b) => a - b
  );
  const defaultVol = activeWindow?.volumeNumber ?? volumes[0] ?? 1;
  const [selectedVolume, setSelectedVolume] = useState<number>(defaultVol);

  const [correcting, setCorrecting] = useState<ActionRecordDTO | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const getTermEvalLabel = (gain: number) => {
    const tier = rulePack.termEvaluationTiers.find(
      (t) => gain >= t.min && (t.max == null || gain <= t.max)
    );
    return tier?.label || '—';
  };

  const handleCorrectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correcting || !reason.trim()) return;
    setBusy(true);
    try {
      await onCorrectAction(correcting.id, reason.trim());
      setCorrecting(null);
      setReason('');
    } finally {
      setBusy(false);
    }
  };

  const volWindows = windows
    .filter((w) => w.volumeNumber === selectedVolume)
    .sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const termWindows = volWindows.filter((w) => w.windowType !== 'vacation');
  const vacationWindows = volWindows.filter((w) => w.windowType === 'vacation');
  const termAcademicGain = volWindows[0]?.academicGainInVolume ?? 0;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Matte-Black Top Tab Strip with Inverted Volume Tabs (Image 4 Style!) */}
      <section className="ak-slab overflow-hidden">
        <div className="bg-[#151817] text-white px-4 sm:px-5 pt-3 flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="flex items-end gap-4 flex-wrap">
            <div className="bg-white text-[#141716] px-4 py-2 font-display text-lg sm:text-xl font-black">
              <h1>学院历法与行动纪事</h1>
            </div>
            <div className="flex items-center gap-1 pb-1 md:pb-0">
              {volumes.map((vol) => {
                const hasActive = windows.some(
                  (w) => w.volumeNumber === vol && w.status === 'active'
                );
                const selected = selectedVolume === vol;
                return (
                  <button
                    key={vol}
                    type="button"
                    onClick={() => setSelectedVolume(vol)}
                    className={cn(
                      'px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5',
                      selected
                        ? 'bg-[#eef0ec] text-[#141716]'
                        : 'text-[#a4ada7] hover:text-white'
                    )}
                  >
                    <span>VOL.0{vol}</span>
                    {hasActive && <span className="w-1.5 h-1.5 rounded-full bg-[#d63a2f]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pb-2.5 flex items-center gap-3 text-xs">
            <span className="text-[#9aa39e]">本学期新增学业</span>
            <span className="font-condensed text-xl font-bold text-white leading-none">
              {termAcademicGain} PT
            </span>
            <span className="px-2 py-0.5 bg-[#d9820b] text-white font-bold text-[11px]">
              {getTermEvalLabel(termAcademicGain)}
            </span>
          </div>
        </div>

        {/* Connected Biweekly Operation Stage Strip (Image 1 Style!) */}
        <div className="ak-drafting p-5 space-y-5">
          <div>
            <div className="font-mono-stat text-[11px] font-bold text-[#4e5552] mb-2.5">
              TERM WINDOWS // 第 {selectedVolume} 卷十周正课双周窗口（每窗口 6 单位）
            </div>

            <div className="relative">
              <div className="hidden lg:block absolute left-8 right-8 top-1/2 -translate-y-1/2 h-[2px] bg-[#151817]/20 z-0" />
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {termWindows.map((win, idx) => {
                  const isActive = win.status === 'active';
                  const isClosed = win.status === 'closed';
                  return (
                    <div
                      key={win.id}
                      className={cn(
                        'bg-white border flex flex-col justify-between transition-all shadow-xs',
                        isActive
                          ? 'border-[#d63a2f] ring-1 ring-[#d63a2f]'
                          : isClosed
                            ? 'border-[#d4d9d2] opacity-65'
                            : 'border-[#bfc6bf]'
                      )}
                    >
                      <div
                        className={cn(
                          'px-3 py-1 flex items-center justify-between font-mono-stat text-[10px] font-bold',
                          isActive
                            ? 'bg-[#d63a2f] text-white'
                            : isClosed
                              ? 'bg-[#6d7571] text-white'
                              : 'bg-[#151817] text-[#dce2de]'
                        )}
                      >
                        <span>W-0{idx + 1}</span>
                        <span>{isActive ? 'ACTIVE' : isClosed ? 'CLOSED' : 'STANDBY'}</span>
                      </div>

                      <div className="p-3 space-y-2.5">
                        <div className="font-display font-bold text-sm text-[#141716]">
                          {win.name}
                        </div>

                        <div>
                          <SunBeadMeter
                            remaining={win.remainingByCharacter}
                            total={win.quotaUnits}
                            size="sm"
                          />
                        </div>

                        {isGm && !isActive && (
                          <button
                            type="button"
                            onClick={() => onActivateWindow(win.id)}
                            className="flex items-center gap-1 text-[11px] font-bold text-[#1d5ca8] hover:underline cursor-pointer"
                          >
                            <Play className="w-3 h-3" /> 设为当前窗口
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Distinct Vacation Strip */}
          {vacationWindows.length > 0 && (
            <div>
              <div className="font-mono-stat text-[11px] font-bold text-[#0e8a5f] mb-2 flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5" />
                VACATION QUOTA // 本卷独立假期（10 单位，支持拆分为 5+5 两段）
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {vacationWindows.map((win) => {
                  const isActive = win.status === 'active';
                  const isClosed = win.status === 'closed';
                  return (
                    <div
                      key={win.id}
                      className={cn(
                        'px-4 py-3 bg-white border border-l-4 flex flex-wrap items-center justify-between gap-3',
                        isActive
                          ? 'border-[#0e8a5f] border-l-[#0e8a5f]'
                          : isClosed
                            ? 'border-[#d4d9d2] border-l-[#7c8480] opacity-65'
                            : 'border-[#bfc6bf] border-l-[#0e8a5f]'
                      )}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold text-sm text-[#141716]">
                            {win.name}
                          </span>
                          <span
                            className={cn(
                              'font-mono-stat text-[10px] font-bold px-1.5 py-0.5',
                              isActive
                                ? 'bg-[#0e8a5f] text-white'
                                : 'bg-[#eef0ec] text-[#4e5552]'
                            )}
                          >
                            {isActive ? 'ACTIVE' : isClosed ? 'CLOSED' : 'VACATION'}
                          </span>
                        </div>
                        <SunBeadMeter
                          remaining={win.remainingByCharacter}
                          total={win.quotaUnits}
                          size="sm"
                        />
                      </div>

                      {isGm && (
                        <div className="flex items-center gap-3 text-xs">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => onActivateWindow(win.id)}
                              className="inline-flex items-center gap-1 font-bold text-[#1d5ca8] hover:underline cursor-pointer"
                            >
                              <Play className="w-3 h-3" /> 设为当前窗口
                            </button>
                          )}
                          {win.quotaUnits === 10 && !isClosed && (
                            <button
                              type="button"
                              onClick={() => onSplitVacation(win.id)}
                              className="inline-flex items-center gap-1 font-bold text-[#d9820b] hover:underline cursor-pointer"
                            >
                              <Split className="w-3 h-3" /> 拆分为两段 (5+5)
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="ak-ruler-ticks border-t border-[#d4d9d2]" />
      </section>

      {/* Immutable Action Ledger Table */}
      <section className="ak-slab overflow-hidden">
        <div className="px-5 py-3 bg-[#151817] text-white flex items-center justify-between">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <History className="w-4 h-4 text-[#42c997]" />
            不可变行动历史与修正记录
          </h2>
          <span className="font-mono-stat text-xs text-[#9aa39e]">
            {recentActions.length} ENTRIES
          </span>
        </div>

        {recentActions.length === 0 ? (
          <div className="text-xs text-[#7c8480] py-10 text-center bg-white">
            尚无已执行的行动记录。
          </div>
        ) : (
          <div className="overflow-x-auto bg-white">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#f5f6f3] border-b border-[#d4d9d2] font-mono-stat text-[11px] text-[#4e5552]">
                  <th className="py-2.5 px-4 font-bold">WINDOW</th>
                  <th className="py-2.5 px-4 font-bold">CHARACTER</th>
                  <th className="py-2.5 px-4 font-bold">ACTION &amp; TARGET</th>
                  <th className="py-2.5 px-4 font-bold text-right">DELTA</th>
                  {isGm && <th className="py-2.5 px-4 font-bold text-right">AUDIT</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e8e3]">
                {recentActions.map((act) => (
                  <tr
                    key={act.id}
                    className={cn(
                      'hover:bg-[#f5f6f3] transition-colors',
                      act.correctedByAuditId && 'opacity-50 line-through'
                    )}
                  >
                    <td className="py-2.5 px-4 font-mono-stat text-[#6d7571] whitespace-nowrap">
                      {act.windowName}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-[#141716] whitespace-nowrap">
                      {act.characterName}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 bg-[#151817] text-white font-bold text-[11px]">
                          {act.actionName}
                        </span>
                        {act.targetLabel && (
                          <span className="font-bold text-[#1d5ca8]">→ {act.targetLabel}</span>
                        )}
                        {act.isCorrection && (
                          <span className="px-1.5 py-0.5 bg-[#d63a2f] text-white font-bold">
                            GM 审计修正
                          </span>
                        )}
                      </div>
                      {act.note && (
                        <div className="text-[11px] text-[#7c8480] mt-0.5">{act.note}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-stat whitespace-nowrap">
                      <span className="text-[#d9820b] font-bold">-{act.timeCost} TU</span>
                      {act.progressDelta !== 0 && (
                        <span className="text-[#0e8a5f] ml-2 font-bold">
                          {act.progressDelta > 0
                            ? `+${act.progressDelta}`
                            : act.progressDelta}{' '}
                          进度
                        </span>
                      )}
                      {act.projectProgressDelta !== 0 && (
                        <span className="text-[#6d3fa0] ml-2 font-bold">
                          项目{' '}
                          {act.projectProgressDelta > 0
                            ? `+${act.projectProgressDelta}`
                            : act.projectProgressDelta}
                        </span>
                      )}
                    </td>
                    {isGm && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {!act.correctedByAuditId && !act.isCorrection && (
                          <button
                            type="button"
                            onClick={() => setCorrecting(act)}
                            className="text-[11px] font-bold text-[#d63a2f] hover:underline cursor-pointer"
                          >
                            GM 修正
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ModalFolio
        open={Boolean(correcting)}
        onClose={() => setCorrecting(null)}
        title="GM 审计修正行动"
        subtitle="AUDITED REVERSAL // 原记录永久留存，生成冲正条目并写入审计日志"
      >
        <form onSubmit={handleCorrectSubmit} className="space-y-4">
          <div className="text-xs bg-[#fceae8] p-3.5 border-l-3 border-[#d63a2f] text-[#ad2920]">
            待修正记录：<strong>{correcting?.characterName}</strong> · {correcting?.actionName}{' '}
            → {correcting?.targetLabel}（-{correcting?.timeCost} TU，进度 +
            {correcting?.progressDelta}）
          </div>
          <div>
            <label className="block text-xs font-bold text-[#4e5552] mb-1">
              修正原因（必填）
            </label>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="例如：玩家误选目标轨道，回退本次行动额度与进度"
              className="w-full ak-input px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#d4d9d2]">
            <WaxSealButton type="button" variant="ghost" onClick={() => setCorrecting(null)}>
              取消
            </WaxSealButton>
            <WaxSealButton type="submit" variant="danger" disabled={busy}>
              <ShieldCheck className="w-4 h-4" /> 确认审计冲正
            </WaxSealButton>
          </div>
        </form>
      </ModalFolio>
    </div>
  );
}
