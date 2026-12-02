'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArrowRight,
  Copy,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch, ApiClientError, logout } from '@/lib/api-client';
import { isBearerMode } from '@/lib/browser-session';
import type { AuthUserDTO, CampaignSummaryDTO } from '@/lib/view-models';
import { ModalFolio, RankSealBadge, WaxSealButton } from '@/components/ui/primitives';
import { MagaambyaWireframeCrest } from '@/components/ui/GameArt';

interface RulePackSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  systemTag: string;
  latestVersion: string;
  variants: Array<{ key: string; name: string; description: string }>;
}

export default function HomePortalPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUserDTO | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignSummaryDTO[]>([]);
  const [rulePacks, setRulePacks] = useState<RulePackSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rulePackSlug, setRulePackSlug] = useState('magaambya-sot-v1');
  const [variantKey, setVariantKey] = useState('standard_4vol');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    try {
      const me = await apiFetch<{ user: AuthUserDTO | null }>('/api/auth/me');
      if (!me.user) {
        router.replace('/login');
        return;
      }
      setUser(me.user);
      const [cRes, rpRes] = await Promise.all([
        apiFetch<{ campaigns: CampaignSummaryDTO[] }>('/api/campaigns'),
        apiFetch<{ rulePacks: RulePackSummary[] }>('/api/rule-packs'),
      ]);
      setCampaigns(cRes.campaigns);
      setRulePacks(rpRes.rulePacks);
      if (rpRes.rulePacks[0]) {
        setRulePackSlug(rpRes.rulePacks[0].slug);
        setVariantKey(rpRes.rulePacks[0].variants[0]?.key || 'standard_4vol');
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) router.replace('/login');
      else setError(err instanceof Error ? err.message : '加载战役失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedPack = rulePacks.find((p) => p.slug === rulePackSlug);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ campaign: CampaignSummaryDTO }>('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          rulePackSlug,
          variantKey,
        }),
      });
      setCreateOpen(false);
      router.push(`/campaigns/${res.campaign.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClone = async (id: string) => {
    await apiFetch(`/api/campaigns/${id}/clone`, { method: 'POST', body: '{}' });
    await loadData();
  };

  const handleArchive = async (c: CampaignSummaryDTO) => {
    await apiFetch(`/api/campaigns/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: c.status === 'archived' ? 'active' : 'archived' }),
    });
    await loadData();
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('确认永久删除该战役及其所有进度数据？')) return;
    await apiFetch(`/api/campaigns/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const handleLogout = async () => {
    try { await logout(); router.replace('/login'); }
    catch (err) {
      if (isBearerMode()) router.replace(`/login?error=${encodeURIComponent('本页会话已清除，服务端注销失败，请重新认证')}`);
      else setError(err instanceof Error ? err.message : '注销失败');
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center font-mono-stat text-xs font-bold text-[#4e5552]">
        LOADING ARCHIVE...
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="bg-[#151817] text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-[#232826] border border-white/15 px-2.5 py-1">
              <MagaambyaWireframeCrest className="w-10 h-6" />
            </div>
            <div>
              <div className="font-editorial text-xl font-bold tracking-wide">
                Campus Chronicle{' '}
                <span className="font-display text-sm text-[#42c997] font-semibold">
                  · 玛甘比校园纪事
                </span>
              </div>
              <div className="font-mono-stat text-[11px] text-[#8c9691]">
                {user?.displayName} (@{user?.username})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <WaxSealButton
              variant="seal"
              size="md"
              onClick={() => setCreateOpen(true)}
              data-testid="create-campaign-btn"
            >
              <Plus className="w-4 h-4" /> 创建战役
            </WaxSealButton>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 text-[#9aa39e] hover:text-[#d63a2f] cursor-pointer"
              title="退出登录"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="mg-branch-ribbon" />
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-8 space-y-6 animate-fade-up">
        {error && <p role="alert" className="text-sm text-[#d63a2f]">{error}</p>}
        <div className="ak-slab overflow-hidden">
          <div className="bg-[#151817] text-white px-5 pt-3 flex items-end justify-between gap-3">
            <div className="bg-white text-[#141716] px-4 py-2 font-display text-lg font-black">
              <h1>我的战役书卷</h1>
            </div>
            <div className="pb-2 font-mono-stat text-xs text-[#9aa39e]">
              TOTAL {String(campaigns.length).padStart(2, '0')}
            </div>
          </div>

          {campaigns.length === 0 ? (
            <div className="ak-drafting text-center py-16 px-6 space-y-3.5">
              <h2 className="font-display text-xl font-bold text-[#141716]">
                开启你的第一卷学院纪事
              </h2>
              <p className="text-sm text-[#4e5552] max-w-md mx-auto">
                选择内置《万千之力》玛甘比校园成长规则或自定义规则包，创建独立隔离的战役空间。
              </p>
              <WaxSealButton variant="obsidian" size="lg" onClick={() => setCreateOpen(true)}>
                <Plus className="w-4 h-4 text-[#42c997]" /> 创建新战役
              </WaxSealButton>
            </div>
          ) : (
            <div className="divide-y divide-[#dde2dc]">
              {campaigns.map((c, idx) => (
                <div
                  key={c.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#f5f6f3] transition-colors"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="font-editorial text-3xl font-bold text-[#141716]/25 leading-none pt-0.5 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="font-display font-bold text-lg text-[#141716] hover:text-[#0e8a5f] transition-colors"
                        >
                          {c.name}
                        </Link>
                        <RankSealBadge
                          label={c.role === 'gm' ? 'GM 主持' : '玩家'}
                          tone={c.role === 'gm' ? 'gold' : 'academic'}
                        />
                        <span className="font-mono-stat text-[11px] font-bold px-2 py-0.5 bg-[#151817] text-white">
                          VOL.{String(c.currentStage).padStart(2, '0')}
                        </span>
                        {c.status === 'archived' && (
                          <span className="font-mono-stat text-[10px] font-bold px-2 py-0.5 bg-[#eef0ec] text-[#6d7571]">
                            ARCHIVED
                          </span>
                        )}
                      </div>

                      {c.description && (
                        <p className="text-xs text-[#4e5552] line-clamp-2">{c.description}</p>
                      )}

                      <div className="flex items-center gap-4 text-xs text-[#6d7571] font-mono-stat">
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#0e8a5f]" />
                          {c.memberCount} 成员 · {c.characterCount} 角色
                        </span>
                        <span className="truncate">
                          {c.rulePackId} v{c.ruleVersion}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/campaigns/${c.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#151817] hover:bg-[#0e8a5f] text-white text-xs font-bold transition-colors"
                    >
                      进入战役 <ArrowRight className="w-3.5 h-3.5" />
                    </Link>

                    {c.role === 'gm' && (
                      <div className="flex items-center gap-0.5 pl-1 border-l border-[#d4d9d2]">
                        <button
                          type="button"
                          onClick={() => handleClone(c.id)}
                          title="复制战役规则与 NPC 模板"
                          className="p-2 text-[#6d7571] hover:text-[#141716] hover:bg-[#eef0ec] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleArchive(c)}
                          title={c.status === 'archived' ? '取消归档' : '归档战役'}
                          className="p-2 text-[#6d7571] hover:text-[#141716] hover:bg-[#eef0ec] cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c.id)}
                          title="删除战役"
                          className="p-2 text-[#d63a2f] hover:bg-[#fceae8] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      <ModalFolio
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="创建新战役"
        subtitle="NEW CAMPAIGN // 将规则预设复制为本战役独立可编辑版本"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#4e5552] mb-1">战役名称</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：万千之力 · 翡翠枝分团"
              data-testid="campaign-name-input"
              className="w-full ak-input px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4e5552] mb-1">规则预设</label>
            <select
              value={rulePackSlug}
              onChange={(e) => {
                setRulePackSlug(e.target.value);
                const found = rulePacks.find((p) => p.slug === e.target.value);
                if (found?.variants[0]) setVariantKey(found.variants[0].key);
              }}
              className="w-full ak-input px-2.5 py-2 text-sm"
            >
              {rulePacks.map((rp) => (
                <option key={rp.slug} value={rp.slug}>
                  {rp.name} ({rp.slug} v{rp.latestVersion})
                </option>
              ))}
            </select>
          </div>

          {selectedPack && selectedPack.variants.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-[#4e5552] mb-1.5">
                学期制版本
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {selectedPack.variants.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => setVariantKey(v.key)}
                    className={`text-left p-3 border cursor-pointer transition-colors ${
                      variantKey === v.key
                        ? 'bg-[#e4f4ee] text-[#141716] border-[#0e8a5f] border-l-4'
                        : 'bg-white text-[#4e5552] border-[#d4d9d2]'
                    }`}
                  >
                    <div className="font-bold text-xs">{v.name}</div>
                    <div className="text-[11px] opacity-85 mt-1 leading-relaxed">
                      {v.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#4e5552] mb-1">
              战役简介（可选）
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="记录本团背景、房规或跑团时间"
              className="w-full ak-input px-3 py-2 text-sm"
            />
          </div>

          {error && <div className="text-xs text-[#d63a2f]">{error}</div>}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#d4d9d2]">
            <WaxSealButton type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              取消
            </WaxSealButton>
            <WaxSealButton
              type="submit"
              variant="seal"
              disabled={submitting}
              data-testid="submit-create-campaign-btn"
            >
              <Sparkles className="w-4 h-4" /> 创建战役
            </WaxSealButton>
          </div>
        </form>
      </ModalFolio>
    </div>
  );
}
