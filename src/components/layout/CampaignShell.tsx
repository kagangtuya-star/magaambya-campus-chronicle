'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Calendar,
  ChevronLeft,
  Compass,
  FlaskConical,
  HeartHandshake,
  LogOut,
  Menu,
  Scroll,
  Settings2,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CampaignWorkspaceDTO } from '@/lib/view-models';
import { SunBeadMeter, WaxSealButton } from '@/components/ui/primitives';
import { MagaambyaWireframeCrest } from '@/components/ui/GameArt';

export function CampaignShell({
  workspace,
  onSelectCharacter,
  onOpenActionModal,
  onTriggerDailyPrep,
  onLogout,
  busyDailyPrep,
  children,
}: {
  workspace: CampaignWorkspaceDTO;
  onSelectCharacter: (charId: string) => void;
  onOpenActionModal: () => void;
  onTriggerDailyPrep: () => void;
  onLogout: () => void;
  busyDailyPrep?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { campaign, activeCharacter, activeWindow, characters, user, pendingApprovals } =
    workspace;
  const base = `/campaigns/${campaign.id}`;
  const isGm = campaign.role === 'gm';

  const navItems = [
    { href: base, label: '角色书卷', short: '书卷', icon: Scroll, exact: true },
    { href: `${base}/tracks`, label: '成长轨道', short: '轨道', icon: Compass },
    { href: `${base}/bonds`, label: '人际羁绊', short: '羁绊', icon: HeartHandshake },
    { href: `${base}/research`, label: '研究工坊', short: '研究', icon: FlaskConical },
    { href: `${base}/calendar`, label: '学院历法', short: '历法', icon: Calendar },
    ...(isGm
      ? [
          {
            href: `${base}/gm`,
            label: 'GM 工坊',
            short: '工坊',
            icon: Settings2,
            badge: pendingApprovals.length > 0 ? pendingApprovals.length : undefined,
          },
        ]
      : []),
  ];

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Sticky Arknights Architectural Matte-Black Command Bar */}
      <header className="sticky top-0 z-30 bg-[#151817] text-white shadow-md">
        {/* Top Micro Strip (Back + Campaign + Character Switcher) */}
        <div className="border-b border-white/10 px-3 sm:px-6 py-1.5 text-xs">
          <div className="max-w-[1380px] mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {/* Iconic Arknights [< | Wireframe Emblem] Back/Home Capsule (Images 1–4) */}
              <div className="inline-flex items-center bg-[#232826] border border-white/15 shrink-0">
                <Link
                  href="/"
                  title="返回战役大厅"
                  className="px-2 py-1 text-[#d4dad6] hover:bg-white hover:text-[#141716] transition-colors inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-[11px] font-bold">大厅</span>
                </Link>
                <span className="w-px h-4 bg-white/15" />
                <Link
                  href={base}
                  title="返回角色书卷"
                  className="px-2 py-0.5 hover:bg-white/10 transition-colors"
                >
                  <MagaambyaWireframeCrest className="w-9 h-5" />
                </Link>
              </div>

              <span className="font-display font-bold text-white truncate text-xs sm:text-sm">
                {campaign.name}
              </span>
              <span className="hidden sm:inline-flex font-mono-stat text-[10px] font-bold px-1.5 py-0.5 bg-[#0e8a5f] text-white">
                {isGm ? 'GM' : 'STUDENT'}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {characters.length > 0 && (
                <div className="hidden sm:flex items-center gap-1.5">
                  <label
                    htmlFor="desktop-char-select"
                    className="font-mono-stat text-[10px] uppercase text-[#8c9691]"
                  >
                    CHAR
                  </label>
                  <select
                    id="desktop-char-select"
                    value={activeCharacter?.id || ''}
                    onChange={(e) => onSelectCharacter(e.target.value)}
                    className="bg-[#232826] text-white border border-white/20 px-2 py-0.5 text-xs font-semibold focus:outline-none focus:border-[#0e8a5f]"
                  >
                    {characters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name} · LV.{ch.level}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <span className="hidden md:inline text-[11px] text-[#9aa39e]">
                {user.displayName}
              </span>
              <button
                type="button"
                onClick={onLogout}
                title="退出登录"
                className="p-1 text-[#9aa39e] hover:text-[#d63a2f] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Navigation & Quota Bar */}
        <div className="max-w-[1380px] mx-auto px-3 sm:px-6 flex items-stretch justify-between gap-3">
          {/* Left: Window Quota Readout */}
          <div className="flex items-center gap-2.5 py-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-white hover:bg-white/10 cursor-pointer"
              aria-label="打开菜单"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 bg-[#202422] border-l-3 border-l-[#0e8a5f] px-3 py-1.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-condensed text-xs font-bold tracking-wider text-[#42c997]">
                    VOL.{String(activeWindow?.volumeNumber ?? campaign.currentStage).padStart(2, '0')}
                  </span>
                  <span className="text-xs font-bold text-white truncate">
                    {activeWindow ? activeWindow.name : '未激活窗口'}
                  </span>
                  {activeWindow?.windowType === 'vacation' && (
                    <span className="font-mono-stat text-[10px] font-bold px-1.5 bg-[#d9820b] text-white">
                      VACATION
                    </span>
                  )}
                </div>
                {activeWindow && activeCharacter ? (
                  <div className="mt-1">
                    <SunBeadMeter
                      remaining={activeWindow.remainingByCharacter}
                      total={activeWindow.quotaUnits}
                      size="sm"
                      onDark
                    />
                  </div>
                ) : (
                  <div className="text-[11px] text-[#8c9691] mt-0.5">
                    {activeCharacter ? '等待 GM 激活窗口' : '请先创建角色'}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Center: Inverted Pure-White Active Tab Strip (Image 4 Style!) */}
          <nav aria-label="主导航" className="hidden lg:flex items-end gap-1 pt-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'px-4 py-2.5 text-xs font-bold flex items-center gap-1.5 transition-colors relative',
                    active
                      ? 'bg-[#eef0ec] text-[#141716]'
                      : 'text-[#b5bdb8] hover:text-white hover:bg-[#232826]'
                  )}
                >
                  <Icon
                    className={cn(
                      'w-3.5 h-3.5',
                      active ? 'text-[#0e8a5f]' : 'text-[#8c9691]'
                    )}
                  />
                  <span>{item.label}</span>
                  {'badge' in item && item.badge ? (
                    <span className="font-mono-stat text-[10px] px-1.5 py-0.2 bg-[#d63a2f] text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* Right: Daily Prep + Primary Action Trigger */}
          <div className="flex items-center gap-2 py-2 shrink-0">
            {activeCharacter && (
              <>
                <button
                  type="button"
                  onClick={onTriggerDailyPrep}
                  disabled={busyDailyPrep}
                  title="执行游戏内每日准备并恢复每日资源"
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#232826] hover:bg-[#2f3633] border border-white/15 text-white text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Sun className="w-3.5 h-3.5 text-[#f0b44c]" />
                  <span className="hidden xl:inline">每日准备</span>
                </button>

                <WaxSealButton
                  variant="seal"
                  size="md"
                  onClick={onOpenActionModal}
                  disabled={!activeWindow}
                  data-testid="hud-execute-action"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>执行行动</span>
                </WaxSealButton>
              </>
            )}
          </div>
        </div>
        {/* Razor 3px Magaambya Five-Branch Ribbon */}
        <div className="mg-branch-ribbon" />
      </header>

      {/* Main High-Key Graphic Stage */}
      <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-12">
        {children}
      </main>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#151817]/55 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[84vw] bg-white border-r-2 border-[#151817] h-full flex flex-col">
            <div className="bg-[#151817] text-white px-4 py-3.5 flex items-center justify-between">
              <div className="min-w-0">
                <div className="font-mono-stat text-[10px] text-[#42c997]">MAGAAMBYA</div>
                <div className="font-display font-bold text-sm truncate">{campaign.name}</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-[#a4ada7] hover:text-white"
                aria-label="关闭菜单"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mg-branch-ribbon" />

            {characters.length > 0 && (
              <div className="p-4 border-b border-[#d4d9d2]">
                <label className="block font-mono-stat text-[10px] font-bold text-[#6d7571] mb-1">
                  ACTIVE CHARACTER
                </label>
                <select
                  value={activeCharacter?.id || ''}
                  onChange={(e) => {
                    onSelectCharacter(e.target.value);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full ak-input px-2.5 py-2 text-sm font-semibold"
                >
                  {characters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} · LV.{ch.level}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'flex items-center justify-between px-3 py-2.5 text-sm font-bold transition-colors',
                      active
                        ? 'bg-[#151817] text-white border-l-4 border-l-[#0e8a5f]'
                        : 'text-[#353b38] hover:bg-[#eef0ec]'
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={cn('w-4 h-4', active ? 'text-[#42c997]' : 'text-[#6d7571]')}
                      />
                      {item.label}
                    </span>
                    {'badge' in item && item.badge ? (
                      <span className="font-mono-stat text-[10px] px-1.5 py-0.2 bg-[#d63a2f] text-white">
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>

            <div className="p-4 border-t border-[#d4d9d2] flex items-center justify-between text-xs">
              <Link
                href="/"
                className="font-bold text-[#0e8a5f] hover:underline"
                onClick={() => setMobileMenuOpen(false)}
              >
                ← 战役大厅
              </Link>
              <button
                type="button"
                onClick={onLogout}
                className="text-[#6d7571] hover:text-[#d63a2f] flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> 退出
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Dock */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#151817] border-t-2 border-[#0e8a5f] px-1 py-1.5 shadow-lg">
        <div className="flex items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-bold transition-colors',
                  active ? 'text-[#42c997]' : 'text-[#9aa39e]'
                )}
              >
                <Icon className="w-4 h-4" />
                <span>{item.short}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
