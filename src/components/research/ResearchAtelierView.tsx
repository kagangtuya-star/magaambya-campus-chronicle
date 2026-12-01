'use client';

import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CampaignWorkspaceDTO, ResearchProjectDTO } from '@/lib/view-models';
import { ModalFolio, RankSealBadge, WaxSealButton } from '@/components/ui/primitives';

const CONTRIBUTOR_COLORS = ['#1d5ca8', '#0e8a5f', '#d63a2f', '#d9820b', '#6d3fa0'];

const STATUS_LABELS: Record<
  ResearchProjectDTO['status'],
  { label: string; cls: string }
> = {
  draft: { label: 'DRAFT · 草稿', cls: 'bg-[#eef0ec] text-[#4e5552]' },
  pending_approval: { label: 'REVIEW · 待审批', cls: 'bg-[#6d3fa0] text-white' },
  active: { label: 'ACTIVE · 研究中', cls: 'bg-[#1d5ca8] text-white' },
  completed: { label: 'COMPLETE · 已完成', cls: 'bg-[#0e8a5f] text-white' },
  archived: { label: 'ARCHIVED · 已归档', cls: 'bg-[#7c8480] text-white' },
};

const FILTER_TABS = [
  { key: 'all', label: '进行与完成' },
  { key: 'pending_approval', label: '待审批' },
  { key: 'active', label: '研究中' },
  { key: 'completed', label: '已完成' },
  { key: 'archived', label: '已归档' },
];

export function ResearchAtelierView({
  workspace,
  onCreateProject,
  onUpdateProjectStatus,
  onClaimOutcome,
  onOpenActionModal,
}: {
  workspace: CampaignWorkspaceDTO;
  onCreateProject: (payload: {
    name: string;
    branchKey: string;
    scaleKey: string;
    targetProgress: number;
    outcomeType: 'spell' | 'feat' | 'item' | 'custom';
    outcomeSummary: string;
    specDetails: string;
  }) => Promise<void>;
  onUpdateProjectStatus: (
    projectId: string,
    status: ResearchProjectDTO['status']
  ) => Promise<void>;
  onClaimOutcome: (projectId: string) => Promise<void>;
  onOpenActionModal: (actionKey?: string, targetId?: string) => void;
}) {
  const { researchProjects, rulePack, campaign, activeCharacter } = workspace;
  const academicTracks = rulePack.tracks.filter((t) => t.category === 'academic');
  const isGm = campaign.role === 'gm';

  const [createOpen, setCreateOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [expandedSpecId, setExpandedSpecId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [branchKey, setBranchKey] = useState(academicTracks[0]?.key || 'spell_theory');
  const [scaleKey, setScaleKey] = useState(rulePack.researchScales[0]?.key || 'small');
  const [customTarget, setCustomTarget] = useState<number>(
    rulePack.researchScales[0]?.requiredProgress || 12
  );
  const [outcomeType, setOutcomeType] = useState<'spell' | 'feat' | 'item' | 'custom'>('spell');
  const [outcomeSummary, setOutcomeSummary] = useState('');
  const [specDetails, setSpecDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const filtered = researchProjects.filter((p) =>
    filterStatus === 'all' ? p.status !== 'archived' : p.status === filterStatus
  );

  const handleScaleChange = (sk: string) => {
    setScaleKey(sk);
    const scale = rulePack.researchScales.find((s) => s.key === sk);
    if (scale) setCustomTarget(scale.requiredProgress);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await onCreateProject({
        name: name.trim(),
        branchKey,
        scaleKey,
        targetProgress: customTarget,
        outcomeType,
        outcomeSummary: outcomeSummary.trim(),
        specDetails: specDetails.trim(),
      });
      setCreateOpen(false);
      setName('');
      setOutcomeSummary('');
      setSpecDetails('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '登记失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Matte-Black Top Tab Strip (Image 4 Style) */}
      <div className="ak-slab overflow-hidden">
        <div className="bg-[#151817] text-white px-4 sm:px-5 pt-3 flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="flex items-end gap-4">
            <div className="bg-white text-[#141716] px-4 py-2 font-display text-lg sm:text-xl font-black">
              <h1>研究工坊</h1>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
              {FILTER_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setFilterStatus(t.key)}
                  className={cn(
                    'px-3 py-2 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer',
                    filterStatus === t.key
                      ? 'bg-[#eef0ec] text-[#141716]'
                      : 'text-[#a4ada7] hover:text-white'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pb-2.5">
            <WaxSealButton
              variant="seal"
              size="sm"
              onClick={() => setCreateOpen(true)}
              data-testid="new-research-btn"
            >
              <Plus className="w-4 h-4" /> 登记项目
            </WaxSealButton>
          </div>
        </div>
      </div>

      {/* Drafting Blueprint Plates */}
      {filtered.length === 0 ? (
        <div className="ak-slab ak-drafting text-center py-14 px-6 space-y-2.5">
          <FlaskConical className="w-9 h-9 text-[#1d5ca8] mx-auto" />
          <div className="font-display font-bold text-xl text-[#141716]">
            当前筛选下暂无研究蓝图
          </div>
          <p className="text-xs text-[#4e5552] max-w-md mx-auto">
            点击「登记项目」提交原创法术、专长或魔法物品设计；投入研究行动时同步累积对应学业专业学分。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((proj) => {
            const pct = Math.min(
              100,
              Math.round((proj.currentProgress / Math.max(proj.targetProgress, 1)) * 100)
            );
            const st = STATUS_LABELS[proj.status];
            const byChar = new Map<string, { name: string; total: number }>();
            for (const c of proj.contributions) {
              const prev = byChar.get(c.characterId) || { name: c.characterName, total: 0 };
              prev.total += c.amount;
              byChar.set(c.characterId, prev);
            }
            const contributors = [...byChar.entries()];
            const hasClaimed =
              activeCharacter && proj.claimedByCharacterIds.includes(activeCharacter.id);
            const specOpen = expandedSpecId === proj.id;

            return (
              <article
                key={proj.id}
                className="ak-slab ak-drafting overflow-hidden border-l-4 border-l-[#1d5ca8]"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Left 8 Cols: Specification Plate */}
                  <div className="lg:col-span-8 p-5 space-y-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'font-mono-stat text-[10px] font-bold px-2 py-0.5',
                          st.cls
                        )}
                      >
                        {st.label}
                      </span>
                      <h2 className="font-display text-xl font-black text-[#141716]">
                        {proj.name}
                      </h2>
                      <RankSealBadge label={proj.branchName} tone="academic" />
                      <RankSealBadge
                        label={
                          proj.outcomeType === 'spell'
                            ? '法术/仪式'
                            : proj.outcomeType === 'feat'
                              ? '原创专长'
                              : proj.outcomeType === 'item'
                                ? '原创物品/配方'
                                : '自定义成果'
                        }
                        tone="research"
                      />
                    </div>

                    {proj.outcomeSummary && (
                      <div className="text-sm text-[#141716] bg-white px-3.5 py-2.5 border border-[#d4d9d2] border-l-3 border-l-[#151817]">
                        <span className="font-bold text-[#1d5ca8]">预期成果：</span>
                        {proj.outcomeSummary}
                      </div>
                    )}

                    {/* Multi-Contributor Bar */}
                    <div className="space-y-1.5">
                      <div className="h-2.5 bg-[#e2e6e0] overflow-hidden flex">
                        {contributors.map(([charId, info], idx) => {
                          const segPct =
                            (info.total / Math.max(proj.targetProgress, 1)) * 100;
                          return (
                            <div
                              key={charId}
                              style={{
                                width: `${Math.min(100, segPct)}%`,
                                backgroundColor:
                                  CONTRIBUTOR_COLORS[idx % CONTRIBUTOR_COLORS.length],
                              }}
                              title={`${info.name}: +${info.total}`}
                            />
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-3 text-[#4e5552]">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#6d7571]">
                            <Users className="w-3.5 h-3.5 text-[#1d5ca8]" />
                            合作贡献
                          </span>
                          {contributors.length === 0 ? (
                            <span className="text-[#878f8b]">尚未投入进度</span>
                          ) : (
                            contributors.map(([charId, info], idx) => (
                              <span
                                key={charId}
                                className="inline-flex items-center gap-1.5 font-mono-stat text-[11px]"
                              >
                                <span
                                  className="w-2.5 h-2.5 inline-block"
                                  style={{
                                    backgroundColor:
                                      CONTRIBUTOR_COLORS[idx % CONTRIBUTOR_COLORS.length],
                                  }}
                                />
                                <span>{info.name}</span>
                                <span className="font-bold text-[#141716]">+{info.total}</span>
                              </span>
                            ))
                          )}
                        </div>

                        {proj.specDetails && (
                          <button
                            type="button"
                            onClick={() => setExpandedSpecId(specOpen ? null : proj.id)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#1d5ca8] hover:underline cursor-pointer"
                          >
                            {specOpen ? (
                              <>
                                收起设计规格 <ChevronUp className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                查看设计规格 <ChevronDown className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {specOpen && proj.specDetails && (
                      <div className="text-xs text-[#353b38] whitespace-pre-wrap bg-white border border-[#d4d9d2] p-3.5 leading-relaxed">
                        {proj.specDetails}
                      </div>
                    )}
                  </div>

                  {/* Right 4 Cols: High-Contrast Completion Counter & Action Pill */}
                  <div className="lg:col-span-4 bg-white border-t lg:border-t-0 lg:border-l border-[#d4d9d2] p-5 flex flex-col justify-between gap-4 relative overflow-hidden">
                    <div className="pointer-events-none absolute top-0 right-0 w-16 h-full ak-halftone opacity-40" />
                    <div className="flex items-baseline justify-between lg:block lg:text-right relative">
                      <div className="font-mono-stat text-[10px] font-bold text-[#6d7571]">
                        BLUEPRINT COMPLETION
                      </div>
                      <div className="font-editorial text-4xl font-bold text-[#141716] mt-0.5 leading-none">
                        {proj.currentProgress}/{proj.targetProgress}
                      </div>
                      <div className="font-mono-stat text-xs font-bold text-[#0e8a5f] mt-1">
                        {pct}% COMPLETED
                      </div>
                    </div>

                    <div className="space-y-2 relative">
                      {proj.status === 'active' &&
                        proj.currentProgress < proj.targetProgress &&
                        workspace.activeWindow && (
                          <WaxSealButton
                            variant="obsidian"
                            size="md"
                            className="w-full"
                            onClick={() => onOpenActionModal('research_project', proj.id)}
                            data-testid={`contribute-project-${proj.id}`}
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[#42c997]" /> 投入研究 (1 TU)
                          </WaxSealButton>
                        )}

                      {proj.status === 'completed' &&
                        activeCharacter &&
                        (hasClaimed ? (
                          <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#096746] bg-[#e4f4ee] border border-[#aadbc8] py-2">
                            <CheckCircle2 className="w-4 h-4" /> 已领取研究成果
                          </div>
                        ) : (
                          <WaxSealButton
                            variant="canopy"
                            size="md"
                            className="w-full"
                            onClick={() => onClaimOutcome(proj.id)}
                          >
                            领取研究成果
                          </WaxSealButton>
                        ))}

                      {isGm && (
                        <div className="flex items-center gap-2 pt-1">
                          {proj.status === 'pending_approval' && (
                            <WaxSealButton
                              variant="gold"
                              size="sm"
                              className="flex-1"
                              onClick={() => onUpdateProjectStatus(proj.id, 'active')}
                            >
                              批准立项
                            </WaxSealButton>
                          )}
                          {proj.status !== 'archived' && (
                            <WaxSealButton
                              variant="ghost"
                              size="sm"
                              className="flex-1"
                              onClick={() => onUpdateProjectStatus(proj.id, 'archived')}
                            >
                              <Archive className="w-3.5 h-3.5" /> 归档
                            </WaxSealButton>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="ak-ruler-ticks border-t border-[#d4d9d2]" />
              </article>
            );
          })}
        </div>
      )}

      {/* Register Research Modal */}
      <ModalFolio
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="登记研究项目"
        subtitle="NEW BLUEPRINT // 提交专业归属、规模档位与预期成果设计"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#4e5552] mb-1">项目名称</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：雨林共鸣术 / 符文避雷护符"
              className="w-full ak-input px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#4e5552] mb-1">
                归属学业专业
              </label>
              <select
                value={branchKey}
                onChange={(e) => setBranchKey(e.target.value)}
                className="w-full ak-input px-2.5 py-2 text-sm"
              >
                {academicTracks.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#4e5552] mb-1">成果类型</label>
              <select
                value={outcomeType}
                onChange={(e) =>
                  setOutcomeType(e.target.value as 'spell' | 'feat' | 'item' | 'custom')
                }
                className="w-full ak-input px-2.5 py-2 text-sm"
              >
                <option value="spell">原创法术 / 仪式</option>
                <option value="feat">原创专长</option>
                <option value="item">原创魔法物品 / 配方</option>
                <option value="custom">其他自定义奖励</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#4e5552] mb-1">项目规模</label>
              <select
                value={scaleKey}
                onChange={(e) => handleScaleChange(e.target.value)}
                className="w-full ak-input px-2.5 py-2 text-sm"
              >
                {rulePack.researchScales.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name} ({s.requiredProgress} 点)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#4e5552] mb-1">
                目标进度（满 60 可减半）
              </label>
              <input
                type="number"
                min={1}
                value={customTarget}
                onChange={(e) => setCustomTarget(Number(e.target.value))}
                className="w-full ak-input px-3 py-2 text-sm font-mono-stat"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4e5552] mb-1">
              预期成果简述
            </label>
            <input
              value={outcomeSummary}
              onChange={(e) => setOutcomeSummary(e.target.value)}
              placeholder="例如：2 环自然法术，2 动作，30 尺范围..."
              className="w-full ak-input px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4e5552] mb-1">
              设计规格与备注（可选）
            </label>
            <textarea
              rows={3}
              value={specDetails}
              onChange={(e) => setSpecDetails(e.target.value)}
              placeholder="法术传统、动作、特征、豁免或制作材料等"
              className="w-full ak-input px-3 py-2 text-sm"
            />
          </div>

          {error && <div className="text-xs text-[#d63a2f]">{error}</div>}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#d4d9d2]">
            <WaxSealButton type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              取消
            </WaxSealButton>
            <WaxSealButton type="submit" variant="seal" disabled={submitting}>
              {isGm ? '创建并激活' : '提交 GM 审批'}
            </WaxSealButton>
          </div>
        </form>
      </ModalFolio>
    </div>
  );
}
