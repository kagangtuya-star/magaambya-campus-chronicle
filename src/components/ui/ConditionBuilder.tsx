'use client';

import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ConditionNode } from '@/engine/types';

const OP_OPTIONS = [
  { value: 'LEVEL_GTE', label: '角色等级 ≥' },
  { value: 'TRACK_PROGRESS_GTE', label: '轨道进度 ≥' },
  { value: 'DERIVED_GTE', label: '派生指标 ≥' },
  { value: 'HAS_ABILITY', label: '拥有能力' },
  { value: 'MILESTONE_CLAIMED', label: '已领取节点' },
  { value: 'EVENT_COMPLETED', label: '已完成剧情事件' },
  { value: 'FLAG_SET', label: '状态标记' },
  { value: 'STAGE_GTE', label: '战役阶段 ≥' },
  { value: 'RESOURCE_GTE', label: '资源余额 ≥' },
] as const;

function createDefaultLeaf(op: string): ConditionNode {
  switch (op) {
    case 'LEVEL_GTE':
      return { op: 'LEVEL_GTE', value: 1 };
    case 'TRACK_PROGRESS_GTE':
      return { op: 'TRACK_PROGRESS_GTE', trackKey: '$SELF', value: 12 };
    case 'DERIVED_GTE':
      return { op: 'DERIVED_GTE', metricKey: 'total_academic', value: 24 };
    case 'HAS_ABILITY':
      return { op: 'HAS_ABILITY', abilityKey: '' };
    case 'MILESTONE_CLAIMED':
      return { op: 'MILESTONE_CLAIMED', trackKey: '$SELF', milestoneKey: '' };
    case 'EVENT_COMPLETED':
      return { op: 'EVENT_COMPLETED', eventKey: '' };
    case 'FLAG_SET':
      return { op: 'FLAG_SET', flag: '', expected: true };
    case 'STAGE_GTE':
      return { op: 'STAGE_GTE', value: 2 };
    case 'RESOURCE_GTE':
      return { op: 'RESOURCE_GTE', resourceKey: 'coop_points', value: 1 };
    default:
      return { op: 'LEVEL_GTE', value: 1 };
  }
}

export function ConditionBuilder({
  value,
  onChange,
}: {
  value?: ConditionNode;
  onChange: (next: ConditionNode | undefined) => void;
}) {
  const mode: 'ALL' | 'ANY' = value && value.op === 'ANY' ? 'ANY' : 'ALL';
  const items: ConditionNode[] = !value
    ? []
    : value.op === 'ALL' || value.op === 'ANY'
      ? value.conditions
      : [value];

  const emit = (nextMode: 'ALL' | 'ANY', nextItems: ConditionNode[]) => {
    if (nextItems.length === 0) onChange(undefined);
    else if (nextItems.length === 1 && nextMode === 'ALL') onChange(nextItems[0]);
    else onChange({ op: nextMode, conditions: nextItems });
  };

  return (
    <div className="border border-[#d4d9d2] bg-[#f5f6f3] p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#141716]">
          <span className="font-mono-stat text-[11px] bg-[#151817] text-white px-1.5 py-0.2">
            AST
          </span>
          <span>前置条件组合</span>
          <select
            value={mode}
            onChange={(e) => emit(e.target.value as 'ALL' | 'ANY', items)}
            className="ak-input px-2 py-0.5 text-xs"
          >
            <option value="ALL">满足全部 (ALL)</option>
            <option value="ANY">满足任一 (ANY)</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => emit(mode, [...items, createDefaultLeaf('LEVEL_GTE')])}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#0e8a5f] hover:underline cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          添加条件
        </button>
      </div>

      {items.length === 0 ? (
        <div className="text-xs text-[#7c8480]">无附加前置条件</div>
      ) : (
        <div className="space-y-2">
          {items.map((node, idx) => (
            <div
              key={idx}
              className="flex flex-wrap items-center gap-2 bg-white border border-[#d4d9d2] p-2"
            >
              <select
                value={node.op}
                onChange={(e) => {
                  const next = [...items];
                  next[idx] = createDefaultLeaf(e.target.value);
                  emit(mode, next);
                }}
                className="ak-input px-2 py-1 text-xs"
              >
                {OP_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>

              {'trackKey' in node && (
                <input
                  value={node.trackKey}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, trackKey: e.target.value } as ConditionNode;
                    emit(mode, next);
                  }}
                  placeholder="轨道 Key ($SELF)"
                  className="ak-input px-2 py-1 text-xs w-32"
                />
              )}
              {'metricKey' in node && (
                <input
                  value={node.metricKey}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, metricKey: e.target.value } as ConditionNode;
                    emit(mode, next);
                  }}
                  placeholder="指标 Key"
                  className="ak-input px-2 py-1 text-xs w-32"
                />
              )}
              {'abilityKey' in node && (
                <input
                  value={node.abilityKey}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, abilityKey: e.target.value } as ConditionNode;
                    emit(mode, next);
                  }}
                  placeholder="能力 Key"
                  className="ak-input px-2 py-1 text-xs w-36"
                />
              )}
              {'milestoneKey' in node && (
                <input
                  value={node.milestoneKey}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, milestoneKey: e.target.value } as ConditionNode;
                    emit(mode, next);
                  }}
                  placeholder="节点 Key"
                  className="ak-input px-2 py-1 text-xs w-32"
                />
              )}
              {'eventKey' in node && (
                <input
                  value={node.eventKey}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, eventKey: e.target.value } as ConditionNode;
                    emit(mode, next);
                  }}
                  placeholder="剧情事件 Key"
                  className="ak-input px-2 py-1 text-xs w-36"
                />
              )}
              {'flag' in node && (
                <input
                  value={node.flag}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, flag: e.target.value } as ConditionNode;
                    emit(mode, next);
                  }}
                  placeholder="标记名称"
                  className="ak-input px-2 py-1 text-xs w-36"
                />
              )}
              {'resourceKey' in node && (
                <input
                  value={node.resourceKey}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, resourceKey: e.target.value } as ConditionNode;
                    emit(mode, next);
                  }}
                  placeholder="资源 Key"
                  className="ak-input px-2 py-1 text-xs w-32"
                />
              )}
              {'value' in node && (
                <input
                  type="number"
                  value={node.value}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...node, value: Number(e.target.value) } as ConditionNode;
                    emit(mode, next);
                  }}
                  className="ak-input px-2 py-1 text-xs w-20 font-mono-stat"
                />
              )}

              <button
                type="button"
                onClick={() => emit(mode, items.filter((_, i) => i !== idx))}
                className="ml-auto text-[#d63a2f] hover:bg-[#fceae8] p-1 cursor-pointer"
                aria-label="删除条件"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
