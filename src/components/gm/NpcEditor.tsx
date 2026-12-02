'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Plus, Save, Trash2 } from 'lucide-react';
import type { AbilityDef, MilestoneDef, NpcAbilityDef, NpcDefinition, RewardDef, RewardEffect, RulePackConfig } from '@/engine/types';
import { NpcDefinitionSchema } from '@/engine/npc';
import { createNpcPreset } from '@/lib/npc-presets';
import { RewardEffectSchema } from '@/engine/schemas';
import { UpdateNpcSchema, type NpcUpdatePreview, type UpdateNpcInput } from '@/lib/npc-input';
import type { NpcWithStateDTO } from '@/lib/view-models';
import { cn } from '@/lib/utils';
import { ConditionBuilder } from '@/components/ui/ConditionBuilder';
import { WaxSealButton } from '@/components/ui/primitives';

const inputClass = 'w-full ak-input px-2.5 py-2 text-sm min-w-0';
const secondaryClass = 'inline-flex items-center justify-center gap-1 border border-[#d4d9d2] px-2.5 py-1.5 text-xs font-semibold hover:bg-[#f5f6f3] disabled:opacity-40';
const newKey = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const id = React.useId();
  return <div className="min-w-0 space-y-1 text-xs font-bold text-[#4e5552]">
    <label htmlFor={id} className="block">{label}</label>
    {React.isValidElement<{ id?: string }>(children) ? React.cloneElement(children, { id }) : children}
  </div>;
}

function NumberField({ label, value, onChange, nullable = false, min = 0 }: {
  label: string; value: number | null | undefined; onChange: (value: number | null) => void; nullable?: boolean; min?: number;
}) {
  return <Field label={label}><input className={inputClass} type="number" min={min} step={1} value={value ?? ''}
    placeholder={nullable ? '不限' : undefined} onChange={(e) => onChange(e.target.value === '' && nullable ? null : Number(e.target.value))} /></Field>;
}

const effectDefaults: Record<RewardEffect['type'], RewardEffect> = {
  MANUAL_SETTLEMENT: { type: 'MANUAL_SETTLEMENT', title: '自定义奖励', instructions: '由 GM 结算。' },
  GRANT_CHOICE: { type: 'GRANT_CHOICE', choiceGroup: 'custom_choice', count: 1, description: '选择一项奖励', options: [] },
  GRANT_ABILITY: { type: 'GRANT_ABILITY', abilityKey: '' },
  MODIFY_TRACK_PROGRESS: { type: 'MODIFY_TRACK_PROGRESS', trackKey: '$SELF', delta: 1 },
  MODIFY_RESOURCE: { type: 'MODIFY_RESOURCE', resourceKey: 'coop_points', deltaCurrent: 1 },
  CREATE_RESOURCE_POOL: { type: 'CREATE_RESOURCE_POOL', resourceKey: 'custom_resource', name: '自定义资源', max: 1, recoveryTrigger: 'daily_prep' },
  UNLOCK_TRACK: { type: 'UNLOCK_TRACK', trackKey: '' },
  UNLOCK_MILESTONE: { type: 'UNLOCK_MILESTONE', trackKey: '$SELF', milestoneKey: '' },
  UNLOCK_RESEARCH_SLOT: { type: 'UNLOCK_RESEARCH_SLOT', slotNumber: 1, description: '新增研究槽位' },
  SET_FLAG: { type: 'SET_FLAG', flag: 'custom_flag', value: true },
  GRANT_BUILD_SLOT: { type: 'GRANT_BUILD_SLOT', slotKey: 'custom_slot', name: '构筑位', tier: 1, minLevel: 1, maxFeatLevel: 1 },
  QUALIFY_BUILD_SLOT: { type: 'QUALIFY_BUILD_SLOT', maxSlotTier: 3, allowedSlotKeys: [], theme: 'NPC 羁绊奖励' },
  INSTALL_ABILITY_TO_SLOT: { type: 'INSTALL_ABILITY_TO_SLOT', slotKey: '', abilityKey: '' },
  GRANT_BORROW_CATALOG: { type: 'GRANT_BORROW_CATALOG', catalogKey: 'custom_catalog', catalogName: '借用目录', maxItems: 1, maxItemLevelFormula: 'level' },
};
const effectLabels: Record<RewardEffect['type'], string> = {
  MANUAL_SETTLEMENT: 'GM 手动结算', GRANT_CHOICE: '选择奖励', GRANT_ABILITY: '授予规则包能力',
  MODIFY_TRACK_PROGRESS: '调整轨道进度', MODIFY_RESOURCE: '调整资源', CREATE_RESOURCE_POOL: '创建资源池',
  UNLOCK_TRACK: '解锁轨道', UNLOCK_MILESTONE: '解锁节点', UNLOCK_RESEARCH_SLOT: '解锁研究槽位',
  SET_FLAG: '设置状态标记', GRANT_BUILD_SLOT: '授予构筑位', QUALIFY_BUILD_SLOT: '构筑奖励资格',
  INSTALL_ABILITY_TO_SLOT: '安装能力', GRANT_BORROW_CATALOG: '授予借用目录',
};
const fieldLabels: Record<string, string> = {
  title: '标题', instructions: '结算说明', category: '分类', abilityKey: '规则包能力标识',
  choiceGroup: '选择组标识', count: '数量', description: '说明', options: '选项（每行一项）',
  fallbackDescription: '替代奖励说明', trackKey: '轨道标识（本轨道用 $SELF）', delta: '进度变化',
  resourceKey: '资源标识', deltaCurrent: '当前值变化', deltaMax: '上限变化', setMax: '设置上限', mode: '叠加方式',
  name: '名称', max: '上限', recoveryTrigger: '恢复时机', sharedGroup: '共享组', milestoneKey: '节点标识',
  branchKey: '分支标识', slotNumber: '槽位序号', costMultiplier: '消耗倍率', flag: '标记标识', value: '标记值',
  slotKey: '槽位标识', tier: '阶位', minLevel: '最低等级', maxFeatLevel: '最高专长等级',
  maxSlotTier: '最高槽位阶位', allowedSlotKeys: '允许槽位（每行一项）', theme: '主题', allowsAttributeBoost: '允许属性提升',
  replaceExisting: '替换已有能力', catalogKey: '目录标识', catalogName: '目录名称', maxItems: '物品数量',
  maxItemLevelFormula: '物品等级公式', highTierItems: '高阶物品数量', highTierCap: '高阶等级上限', normalCap: '普通等级上限',
};

function EffectsEditor({ effects, onChange }: { effects: RewardEffect[]; onChange: (effects: RewardEffect[]) => void }) {
  return <div className="space-y-2">
    {effects.map((effect, index) => <div key={index} className="border border-[#dde2dc] p-3 space-y-2">
      <div className="flex gap-2"><select aria-label="奖励效果类型" className={inputClass} value={effect.type} onChange={(e) => onChange(effects.map((item, i) => i === index ? structuredClone(effectDefaults[e.target.value as RewardEffect['type']]) : item))}>
        {Object.entries(effectLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select><button type="button" className={secondaryClass} aria-label="移除奖励效果" onClick={() => onChange(effects.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></button></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{Object.entries(effect).filter(([key]) => key !== 'type').map(([key, value]) => {
        const change = (next: unknown) => onChange(effects.map((item, i) => i === index ? { ...item, [key]: next } as RewardEffect : item));
        return <Field key={key} label={fieldLabels[key] ?? key}>{typeof value === 'boolean'
          ? <input type="checkbox" checked={value} onChange={(e) => change(e.target.checked)} />
          : Array.isArray(value) ? <textarea className={inputClass} rows={2} value={value.join('\n')} onChange={(e) => change(e.target.value.split('\n').filter(Boolean))} />
            : <input className={inputClass} type={typeof value === 'number' ? 'number' : 'text'} value={value as string | number} onChange={(e) => change(typeof value === 'number' ? Number(e.target.value) : e.target.value)} />}</Field>;
      })}</div>
    </div>)}
    <button type="button" className={secondaryClass} onClick={() => onChange([...effects, structuredClone(effectDefaults.MANUAL_SETTLEMENT)])}><Plus className="h-3.5 w-3.5" />添加奖励效果</button>
    <EffectsJsonEditor key={JSON.stringify(effects)} effects={effects} onChange={onChange} />
  </div>;
}

function EffectsJsonEditor({ effects, onChange }: { effects: RewardEffect[]; onChange: (effects: RewardEffect[]) => void }) {
  const [text, setText] = useState(JSON.stringify(effects, null, 2));
  const [error, setError] = useState('');
  return <details className="text-xs"><summary className="cursor-pointer text-[#6d7571]">高级：编辑完整效果配置</summary>
    <textarea aria-label="完整奖励效果配置" className={`${inputClass} font-mono mt-2`} rows={8} value={text} onChange={(e) => setText(e.target.value)} />
    <button type="button" className={secondaryClass} onClick={() => {
      try {
        const result = RewardEffectSchema.array().safeParse(JSON.parse(text));
        if (!result.success) throw new Error(result.error.issues.map((i) => i.message).join('；'));
        onChange(result.data); setError('');
      } catch (err) { setError(err instanceof Error ? err.message : '效果配置无效'); }
    }}>应用效果配置</button>{error && <p role="alert" className="text-[#ad2920] mt-1">{error}</p>}
  </details>;
}

function CostsEditor({ label, value, rulePack, onChange }: {
  label: string; value: AbilityDef['resourceCosts']; rulePack: RulePackConfig;
  onChange: (costs: NonNullable<AbilityDef['resourceCosts']>) => void;
}) {
  return <div className="space-y-2"><p className="text-xs font-bold">{label}</p>{(value ?? []).map((cost, index) => <div key={index} className="flex gap-2">
    <select aria-label={`${label}资源`} className={inputClass} value={cost.resourceKey} onChange={(e) => onChange((value ?? []).map((c, i) => i === index ? { ...c, resourceKey: e.target.value } : c))}>
      {rulePack.resources.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
    </select><input aria-label={`${label}数量`} className={`${inputClass} max-w-24`} type="number" min={0} value={cost.amount} onChange={(e) => onChange((value ?? []).map((c, i) => i === index ? { ...c, amount: Number(e.target.value) } : c))} />
    <button type="button" className={secondaryClass} aria-label={`移除${label}`} onClick={() => onChange((value ?? []).filter((_, i) => i !== index))}><Trash2 className="w-4 h-4" /></button>
  </div>)}<button type="button" className={secondaryClass} disabled={!rulePack.resources.length} onClick={() => onChange([...(value ?? []), { resourceKey: rulePack.resources[0]?.key || '', amount: 1 }])}><Plus className="h-3.5 w-3.5" />添加消耗</button></div>;
}

export function NpcEditor({ npc, rulePack, onSave, onPreview, onClose, onUploadFile }: {
  npc: NpcWithStateDTO; rulePack: RulePackConfig;
  onSave: (payload: UpdateNpcInput) => Promise<void>;
  onPreview: (payload: UpdateNpcInput) => Promise<NpcUpdatePreview>;
  onClose: () => void; onUploadFile: (file: File) => Promise<string>;
}) {
  const [details, setDetails] = useState({ name: npc.name, title: npc.title, organization: npc.organization,
    loreTopic: npc.loreTopic, bio: npc.bio, avatarUrl: npc.avatarUrl, portraitUrl: npc.portraitUrl,
    tags: npc.tags.join(', '), contactNote: npc.contactNote, visible: npc.visible, contactable: npc.contactable });
  const [baseRevision] = useState(npc.configRevision);
  const [definition, setDefinition] = useState<NpcDefinition>(() => structuredClone({ track: npc.track, coop: npc.coopConfig }));
  const [section, setSection] = useState<'details' | 'track' | 'abilities'>('track');
  const [presetKey, setPresetKey] = useState(npc.themeKey ?? '');
  const [appliedThemeKey, setAppliedThemeKey] = useState(npc.themeKey);
  const [pendingPreset, setPendingPreset] = useState<NpcDefinition | null>(null);
  const [copyAbilityKey, setCopyAbilityKey] = useState(rulePack.abilities[0]?.key ?? '');
  const [preview, setPreview] = useState<{ report: NpcUpdatePreview; payload: UpdateNpcInput } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const update = (fn: (current: NpcDefinition) => NpcDefinition) => { setDefinition(fn); setPreview(null); setError(''); };
  const updateDetails = (patch: Partial<typeof details>) => { setDetails((prev) => ({ ...prev, ...patch })); setPreview(null); };
  const updateMilestone = (key: string, fn: (milestone: MilestoneDef) => MilestoneDef) => update((prev) => ({
    ...prev, track: { ...prev.track, milestones: prev.track.milestones.map((m) => m.key === key ? fn(m) : m) },
  }));
  const updateAbility = (key: string, patch: Partial<NpcAbilityDef>) => update((prev) => ({ ...prev, coop: {
    ...prev.coop, abilities: prev.coop.abilities.map((a) => a.key === key ? { ...a, ...patch } : a),
  } }));
  const milestoneOptions = definition.track.milestones.map((m) => <option key={m.key} value={m.key}>{m.title} · {m.threshold} 点</option>);
  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : '操作失败'); } finally { setBusy(false); }
  };
  const newReward = (): RewardDef => ({ key: newKey('reward'), name: '自定义奖励', description: '由 GM 登记并结算。', effects: [structuredClone(effectDefaults.MANUAL_SETTLEMENT)] });
  const addAbility = (source?: AbilityDef) => update((prev) => ({ ...prev, coop: { ...prev.coop, abilities: [...prev.coop.abilities, {
    ...(source ? structuredClone(source) : { name: '新自定义能力', category: 'coop', tier: 'feature' as const, description: '', resourceCosts: [], dailyLimit: null }),
    key: newKey('npc_ability'), unlockMilestoneKey: null,
  }] } }));

  return <div className="space-y-4" data-testid="npc-editor">
    <div className="ak-slab p-4 flex flex-wrap items-center justify-between gap-3">
      <div><button type="button" disabled={busy} className="flex items-center gap-1 text-xs text-[#6d7571] mb-1" onClick={onClose}><ArrowLeft className="h-4 w-4" />取消编辑并返回</button>
        <h2 className="font-display font-bold text-xl">编辑 NPC：{npc.name}</h2><p className="text-xs text-[#6d7571] mt-1">仅修改当前 NPC。羁绊进度、已领取奖励和当日调用记录保留。</p></div>
      <WaxSealButton variant="seal" disabled={busy} data-testid="npc-preview-btn" onClick={() => attempt(async () => {
        const checked = NpcDefinitionSchema.safeParse(definition);
        if (!checked.success) throw new Error(checked.error.issues.map((i) => i.message).join('；'));
        const { tags, ...rest } = details;
        const payload = UpdateNpcSchema.parse({ ...rest, tags: tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean),
          themeKey: appliedThemeKey, customTrackConfig: checked.data.track, customCoopConfig: checked.data.coop, expectedRevision: baseRevision });
        setPreview({ report: await onPreview(payload), payload });
      })}><Save className="h-4 w-4" />预览保存影响</WaxSealButton>
    </div>
    {error && <p role="alert" className="border border-[#d63a2f] bg-[#fceae8] p-3 text-sm text-[#ad2920] break-words">{error}</p>}
    {preview && <section className="ak-slab p-5 space-y-3" data-testid="npc-save-preview">
      <h3 className="font-bold">保存影响预览</h3>
      <p className="text-sm">新增、修改或移除 {preview.report.changedMilestones.length} 个节点；变更 {preview.report.changedAbilities.length} 项能力。历史奖励不自动重算，当日次数不重置。</p>
      {preview.report.changedMilestones.length > 0 && <p className="text-xs">节点：{preview.report.changedMilestones.map((m) => `${m.previousTitle && m.previousTitle !== m.title ? `${m.previousTitle} → ` : ''}${m.title}${m.removed ? '（移除）' : m.added ? '（新增）' : ''}`).join('、')}</p>}
      {preview.report.changedAbilities.length > 0 && <p className="text-xs">能力：{preview.report.changedAbilities.join('、')}</p>}
      {preview.report.affectedCharacters.length ? <ul className="text-xs space-y-1">{preview.report.affectedCharacters.map((c) => <li key={c.id}>{c.name}：现有进度 {c.progress}；{c.historicalGrants} 条受影响奖励记录保留</li>)}</ul> : <p className="text-xs text-[#6d7571]">暂无角色与该 NPC 的进度或领取记录。</p>}
      {preview.report.warnings.map((warning) => <p key={warning} className="text-xs text-[#9b5904]">{warning}</p>)}
      <WaxSealButton variant="seal" disabled={busy} data-testid="npc-confirm-save-btn" onClick={() => attempt(async () => { await onSave(preview.payload); onClose(); })}>确认保存</WaxSealButton>
    </section>}
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">{([['details', '基本资料'], ['track', '羁绊轨道'], ['abilities', '协力能力']] as const).map(([key, label]) =>
        <button key={key} type="button" aria-pressed={section === key} data-testid={`npc-editor-tab-${key}`} onClick={() => setSection(key)} className={cn(secondaryClass, section === key ? 'bg-[#151817] text-white hover:bg-[#151817]' : 'bg-white')}>{label}</button>)}</div>
      {section === 'details' && <section className="ak-slab p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="NPC 姓名"><input className={inputClass} maxLength={80} value={details.name} onChange={(e) => updateDetails({ name: e.target.value })} /></Field>
          <Field label="身份 / 头衔"><input className={inputClass} value={details.title} onChange={(e) => updateDetails({ title: e.target.value })} /></Field>
          <Field label="所属组织 / 学社"><input className={inputClass} value={details.organization} onChange={(e) => updateDetails({ organization: e.target.value })} /></Field>
          <Field label="主题 Lore"><input className={inputClass} value={details.loreTopic} onChange={(e) => updateDetails({ loreTopic: e.target.value })} /></Field>
          <Field label="标签（逗号分隔）"><input className={inputClass} value={details.tags} onChange={(e) => updateDetails({ tags: e.target.value })} /></Field>
          <Field label="联络说明"><input className={inputClass} value={details.contactNote} onChange={(e) => updateDetails({ contactNote: e.target.value })} /></Field>
          <Field label="头像地址"><input className={inputClass} value={details.avatarUrl ?? ''} onChange={(e) => updateDetails({ avatarUrl: e.target.value || null })} /></Field>
          <Field label="立绘地址"><input className={inputClass} value={details.portraitUrl ?? ''} onChange={(e) => updateDetails({ portraitUrl: e.target.value || null })} /></Field>
        </div>
        <Field label="上传头像与立绘"><input type="file" accept="image/*" className="text-xs max-w-full" onChange={(e) => { const file = e.target.files?.[0]; if (file) void attempt(async () => { const url = await onUploadFile(file); updateDetails({ avatarUrl: url, portraitUrl: url }); }); }} /></Field>
        <Field label="人物简介与偏好话题"><textarea className={inputClass} rows={4} value={details.bio} onChange={(e) => updateDetails({ bio: e.target.value })} /></Field>
        <div className="flex gap-5 text-xs"><label><input type="checkbox" checked={details.visible} onChange={(e) => updateDetails({ visible: e.target.checked })} /> 玩家可见</label><label><input type="checkbox" checked={details.contactable} onChange={(e) => updateDetails({ contactable: e.target.checked })} /> 可联络</label></div>
      </section>}
      {section === 'track' && <div className="space-y-4">
        <section className="ak-slab p-5 space-y-3">
          <div className="flex flex-wrap items-end gap-2"><div className="flex-1 min-w-48"><Field label="从预设重新复制轨道与能力"><select className={inputClass} value={presetKey} onChange={(e) => { setPresetKey(e.target.value); setPendingPreset(null); setPreview(null); }}>
            <option value="">空白自定义</option>{rulePack.npcTemplates.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
          </select></Field></div><button type="button" className={secondaryClass} onClick={() => setPendingPreset(createNpcPreset(rulePack, presetKey || null, details.name))}>预览套用预设</button></div>
          {pendingPreset && <div className="border border-[#d9820b] p-3 space-y-2 text-xs"><p>将替换当前草稿的轨道和能力：{pendingPreset.track.milestones.length} 个节点、{pendingPreset.coop.abilities.length} 项能力。已有同标识节点继续关联历史领取记录。</p>
            <p>节点：{pendingPreset.track.milestones.map((m) => `${m.title}（${m.threshold} 点）`).join('、') || '无'}；能力：{pendingPreset.coop.abilities.map((a) => a.name).join('、') || '无'}</p>
            <button type="button" className={secondaryClass} onClick={() => { update(() => ({ ...pendingPreset, track: { ...pendingPreset.track, key: npc.track.key } })); setAppliedThemeKey(presetKey || null); setPendingPreset(null); }}>套用到草稿</button></div>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3"><Field label="轨道名称"><input className={inputClass} value={definition.track.name} onChange={(e) => update((prev) => ({ ...prev, track: { ...prev.track, name: e.target.value } }))} /></Field>
            <NumberField label="进度上限（留空不限）" nullable value={definition.track.maxProgress} onChange={(value) => update((prev) => ({ ...prev, track: { ...prev.track, maxProgress: value, milestoneCap: value } }))} />
            <Field label="轨道说明"><input className={inputClass} value={definition.track.description} onChange={(e) => update((prev) => ({ ...prev, track: { ...prev.track, description: e.target.value } }))} /></Field></div>
          <p className="text-xs font-bold">章节进度上限</p>{(definition.track.chapterCaps ?? []).map((cap, index) => <div key={index} className="flex items-end gap-2">
            <NumberField label="截至章节" value={cap.maxStage} min={1} onChange={(value) => update((prev) => ({ ...prev, track: { ...prev.track, chapterCaps: prev.track.chapterCaps?.map((c, i) => i === index ? { ...c, maxStage: value ?? 1 } : c) } }))} />
            <NumberField label="该阶段上限" value={cap.cap} onChange={(value) => update((prev) => ({ ...prev, track: { ...prev.track, chapterCaps: prev.track.chapterCaps?.map((c, i) => i === index ? { ...c, cap: value ?? 0 } : c) } }))} />
            <button type="button" className={secondaryClass} aria-label="移除章节上限" onClick={() => update((prev) => ({ ...prev, track: { ...prev.track, chapterCaps: prev.track.chapterCaps?.filter((_, i) => i !== index) } }))}><Trash2 className="h-4 w-4" /></button>
          </div>)}<button type="button" className={secondaryClass} onClick={() => update((prev) => ({ ...prev, track: { ...prev.track, chapterCaps: [...prev.track.chapterCaps ?? [], { maxStage: (prev.track.chapterCaps?.at(-1)?.maxStage ?? 0) + 1, cap: prev.track.maxProgress ?? 60 }] } }))}>添加章节上限</button>
        </section>
        {definition.track.milestones.map((milestone, index) => <section key={milestone.key} className="ak-slab p-5 space-y-3" data-testid={`npc-milestone-${index}`}>
          <div className="flex items-center justify-between gap-2"><h3 className="font-bold">节点 {index + 1}</h3><div className="flex gap-1">
            {([-1, 1] as const).map((direction) => <button key={direction} type="button" className={secondaryClass} aria-label={direction < 0 ? '上移节点' : '下移节点'} disabled={index + direction < 0 || index + direction >= definition.track.milestones.length} onClick={() => update((prev) => {
              const milestones = [...prev.track.milestones]; [milestones[index], milestones[index + direction]] = [milestones[index + direction], milestones[index]];
              return { ...prev, track: { ...prev.track, milestones: milestones.map((m, i) => ({ ...m, order: i + 1 })) } };
            })}>{direction < 0 ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}</button>)}
            <button type="button" className={secondaryClass} onClick={() => {
              const referenced = definition.coop.abilities.some((a) => a.unlockMilestoneKey === milestone.key) || definition.coop.dailyLimitIncreases.some((r) => r.milestoneKey === milestone.key);
              if (referenced) { setError('该节点仍关联能力或调用次数提升，请先修改关联后再移除。'); return; }
              update((prev) => ({ ...prev, track: { ...prev.track, milestones: prev.track.milestones.filter((m) => m.key !== milestone.key).map((m, i) => ({ ...m, order: i + 1 })) } }));
            }}><Trash2 className="h-3.5 w-3.5" />移除节点</button></div></div>
          <p className="font-mono text-[10px] text-[#7c8480] break-all">{milestone.key}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3"><Field label="节点名称"><input className={inputClass} value={milestone.title} onChange={(e) => updateMilestone(milestone.key, (m) => ({ ...m, title: e.target.value }))} /></Field>
            <NumberField label="点数门槛" value={milestone.threshold} onChange={(value) => updateMilestone(milestone.key, (m) => ({ ...m, threshold: value ?? 0 }))} />
            <NumberField label="最低角色等级" value={milestone.minLevel ?? 1} min={1} onChange={(value) => updateMilestone(milestone.key, (m) => ({ ...m, minLevel: value ?? 1 }))} /></div>
          <Field label="节点说明"><textarea className={inputClass} value={milestone.description} onChange={(e) => updateMilestone(milestone.key, (m) => ({ ...m, description: e.target.value }))} /></Field>
          <div className="flex flex-wrap gap-4 text-xs"><label><input type="checkbox" checked={Boolean(milestone.requiresStoryEventKey)} onChange={(e) => updateMilestone(milestone.key, (m) => ({ ...m, requiresStoryEventKey: e.target.checked ? npc.track.milestones.find((n) => n.key === m.key)?.requiresStoryEventKey || `${m.key}_event` : undefined }))} /> 需要完成个人剧情</label>
            <label><input type="checkbox" checked={Boolean(milestone.requiresApproval)} onChange={(e) => updateMilestone(milestone.key, (m) => ({ ...m, requiresApproval: e.target.checked }))} /> 领取需要 GM 审批</label></div>
          <ConditionBuilder value={milestone.condition} onChange={(condition) => updateMilestone(milestone.key, (m) => ({ ...m, condition }))} />
          <p className="text-xs font-bold">节点奖励（多项时选择其中一项领取）</p>{milestone.rewards.map((reward, rewardIndex) => {
            const editReward = (patch: Partial<RewardDef>) => updateMilestone(milestone.key, (m) => ({ ...m, rewards: m.rewards.map((r) => r.key === reward.key ? { ...r, ...patch } : r) }));
            return <details key={reward.key} open={milestone.rewards.length === 1} className="border border-[#d4d9d2] p-3 space-y-2"><summary className="cursor-pointer font-bold text-sm">{reward.name}</summary>
              <Field label="奖励名称"><input className={inputClass} value={reward.name} onChange={(e) => editReward({ name: e.target.value })} /></Field>
              <Field label="奖励说明"><textarea className={inputClass} value={reward.description} onChange={(e) => editReward({ description: e.target.value })} /></Field>
              <label className="text-xs"><input type="checkbox" checked={Boolean(reward.requiresApproval)} onChange={(e) => editReward({ requiresApproval: e.target.checked })} /> 此奖励需要审批</label>
              <EffectsEditor effects={reward.effects} onChange={(effects) => editReward({ effects })} />
              <button type="button" className={secondaryClass} disabled={milestone.rewards.length === 1} onClick={() => updateMilestone(milestone.key, (m) => ({ ...m, rewards: m.rewards.filter((_, i) => i !== rewardIndex) }))}>移除奖励选项</button>
            </details>;
          })}<button type="button" className={secondaryClass} onClick={() => updateMilestone(milestone.key, (m) => ({ ...m, rewards: [...m.rewards, newReward()] }))}>添加奖励选项</button>
        </section>)}
        <button type="button" className={`${secondaryClass} bg-white`} data-testid="npc-add-milestone-btn" onClick={() => update((prev) => {
          const key = newKey('node'); return { ...prev, track: { ...prev.track, milestones: [...prev.track.milestones, { key, title: '新成长节点', threshold: 0, order: prev.track.milestones.length + 1, description: '', minLevel: 1, rewards: [newReward()] }] } };
        })}><Plus className="h-4 w-4" />添加成长节点</button>
      </div>}
      {section === 'abilities' && <div className="space-y-4">
        <section className="ak-slab p-5 space-y-3"><h3 className="font-bold">每日调用规则</h3><p className="text-xs text-[#6d7571]">每日次数随角色显式「每日准备」恢复。单项能力限次与 NPC 共享限次同时生效。</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><NumberField label="NPC 每日总调用上限（留空不限）" nullable value={definition.coop.dailyLimit} onChange={(dailyLimit) => update((prev) => ({ ...prev, coop: { ...prev.coop, dailyLimit } }))} />
            <NumberField label="每日签名协力共享上限（留空不限）" nullable value={definition.coop.signatureDailyLimit} onChange={(signatureDailyLimit) => update((prev) => ({ ...prev, coop: { ...prev.coop, signatureDailyLimit } }))} /></div>
          {definition.coop.dailyLimitIncreases.map((rule, index) => <div key={index} className="flex items-end gap-2"><Field label="领取节点后提升次数"><select className={inputClass} value={rule.milestoneKey} onChange={(e) => update((prev) => ({ ...prev, coop: { ...prev.coop, dailyLimitIncreases: prev.coop.dailyLimitIncreases.map((r, i) => i === index ? { ...r, milestoneKey: e.target.value } : r) } }))}>{milestoneOptions}</select></Field>
            <NumberField label="提升后的上限" value={rule.limit} onChange={(value) => update((prev) => ({ ...prev, coop: { ...prev.coop, dailyLimitIncreases: prev.coop.dailyLimitIncreases.map((r, i) => i === index ? { ...r, limit: value ?? 0 } : r) } }))} />
            <button type="button" className={secondaryClass} aria-label="移除次数提升" onClick={() => update((prev) => ({ ...prev, coop: { ...prev.coop, dailyLimitIncreases: prev.coop.dailyLimitIncreases.filter((_, i) => i !== index) } }))}><Trash2 className="h-4 w-4" /></button></div>)}
          <button type="button" className={secondaryClass} disabled={!definition.track.milestones.length} onClick={() => update((prev) => ({ ...prev, coop: { ...prev.coop, dailyLimitIncreases: [...prev.coop.dailyLimitIncreases, { milestoneKey: prev.track.milestones[0].key, limit: 2 }] } }))}>添加节点次数提升</button>
        </section>
        <div className="ak-slab p-4 flex flex-wrap gap-2"><button type="button" className={secondaryClass} data-testid="npc-add-ability-btn" onClick={() => addAbility()}><Plus className="h-4 w-4" />新建能力</button>
          <select aria-label="复制来源能力" className={`${inputClass} sm:max-w-xs`} value={copyAbilityKey} onChange={(e) => setCopyAbilityKey(e.target.value)}>{rulePack.abilities.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}</select>
          <button type="button" className={secondaryClass} disabled={!copyAbilityKey} onClick={() => addAbility(rulePack.abilities.find((a) => a.key === copyAbilityKey))}><Copy className="h-4 w-4" />从能力库复制</button></div>
        {definition.coop.abilities.length === 0 && <p className="ak-slab p-5 text-sm text-[#6d7571]">尚未配置协力能力，可以新建或从能力库复制。</p>}
        {definition.coop.abilities.map((ability, index) => <section key={ability.key} className="ak-slab p-5 space-y-3" data-testid={`npc-ability-${index}`}>
          <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">能力 {index + 1} · {ability.name}</h3><div className="flex gap-2"><button type="button" className={secondaryClass} onClick={() => {
            const copy = { ...structuredClone(ability), key: newKey('npc_ability'), name: `${ability.name}（副本）` }; update((prev) => ({ ...prev, coop: { ...prev.coop, abilities: [...prev.coop.abilities, copy] } }));
          }}><Copy className="h-3.5 w-3.5" />复制</button><button type="button" className={secondaryClass} onClick={() => update((prev) => ({ ...prev, coop: { ...prev.coop, abilities: prev.coop.abilities.filter((a) => a.key !== ability.key) } }))}><Trash2 className="h-3.5 w-3.5" />移除能力</button></div></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><Field label="能力名称"><input className={inputClass} value={ability.name} onChange={(e) => updateAbility(ability.key, { name: e.target.value })} /></Field>
            <Field label="能力标签"><select className={inputClass} value={ability.tier ?? 'feature'} onChange={(e) => updateAbility(ability.key, { tier: e.target.value as AbilityDef['tier'] })}>{Object.entries({ basic: '基本协力', advanced: '进阶协力', signature: '签名协力', feature: '自定义能力', passive: '被动能力' }).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
            <Field label="动作 / 准备时间"><input className={inputClass} value={ability.actionCost ?? ''} onChange={(e) => updateAbility(ability.key, { actionCost: e.target.value })} /></Field>
            <Field label="领取哪个节点后解锁"><select className={inputClass} value={ability.unlockMilestoneKey ?? ''} onChange={(e) => updateAbility(ability.key, { unlockMilestoneKey: e.target.value || null })}><option value="">无需领取节点</option>{milestoneOptions}</select></Field>
            <NumberField label="额外最低角色等级" min={1} value={ability.minLevel ?? 1} onChange={(value) => updateAbility(ability.key, { minLevel: value ?? 1 })} />
            <NumberField label="该能力每日上限（留空不限）" nullable value={ability.dailyLimit} onChange={(dailyLimit) => updateAbility(ability.key, { dailyLimit })} /></div>
          <Field label="能力效果"><textarea className={inputClass} rows={3} value={ability.description} onChange={(e) => updateAbility(ability.key, { description: e.target.value })} /></Field>
          <label className="block text-xs"><input type="checkbox" checked={Boolean(ability.isSignaturePerNpc)} onChange={(e) => updateAbility(ability.key, { isSignaturePerNpc: e.target.checked })} /> 计入 NPC 的每日签名协力共享次数</label>
          <CostsEditor label="标准消耗" value={ability.resourceCosts} rulePack={rulePack} onChange={(resourceCosts) => updateAbility(ability.key, { resourceCosts })} />
          <ConditionBuilder value={ability.condition} onChange={(condition) => updateAbility(ability.key, { condition })} />
          <label className="block text-xs font-bold"><input type="checkbox" checked={ability.enhancedResourceCosts !== undefined} onChange={(e) => updateAbility(ability.key, { enhancedResourceCosts: e.target.checked ? [] : undefined })} /> 提供强化版本</label>
          {ability.enhancedResourceCosts !== undefined && <div className="border-l-2 border-[#d9820b] pl-3 space-y-3">
            <CostsEditor label="强化消耗" value={ability.enhancedResourceCosts} rulePack={rulePack} onChange={(enhancedResourceCosts) => updateAbility(ability.key, { enhancedResourceCosts })} />
            <Field label="强化 I 效果"><textarea className={inputClass} value={ability.enhancedTier1Desc ?? ''} onChange={(e) => updateAbility(ability.key, { enhancedTier1Desc: e.target.value })} /></Field>
            <p className="text-xs font-bold">强化开放条件（留空即开放）</p><ConditionBuilder value={ability.enhancementCondition} onChange={(enhancementCondition) => updateAbility(ability.key, { enhancementCondition })} />
            <Field label="强化 II 效果"><textarea className={inputClass} value={ability.enhancedTier2Desc ?? ''} onChange={(e) => updateAbility(ability.key, { enhancedTier2Desc: e.target.value })} /></Field>
            <p className="text-xs font-bold">强化 II 额外条件（留空仅提供强化 I）</p><ConditionBuilder value={ability.enhancedTier2Condition} onChange={(enhancedTier2Condition) => updateAbility(ability.key, { enhancedTier2Condition })} />
          </div>}
        </section>)}
      </div>}
    </fieldset>
  </div>;
}
