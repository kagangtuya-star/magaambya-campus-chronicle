'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { browserToken, isBearerMode } from '@/lib/browser-session';
import { popupLogin } from '@/lib/popup-login';
import { WaxSealButton } from '@/components/ui/primitives';
import { MagaambyaCompassReticle, MagaambyaWireframeCrest } from '@/components/ui/GameArt';

interface AuthStatusResponse {
  user: { id: string; displayName: string } | null;
  authConfig: {
    sealchatConfigured: boolean;
    devModeEnabled: boolean;
  };
}

const DEV_PERSONAS = [
  { sub: 'sc_dev_gm_01', username: 'gm_niana', nickname: '导师 妮安娜 (GM)', tag: 'GM' },
  { sub: 'sc_dev_player_01', username: 'student_kofi', nickname: '学员 科菲 (玩家)', tag: 'STUDENT' },
  { sub: 'sc_dev_player_02', username: 'student_zuri', nickname: '学员 祖里 (玩家)', tag: 'STUDENT' },
];

function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [error, setError] = useState(params.get('error') || '');
  const [busy, setBusy] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  const activeLogin = useRef<ReturnType<typeof popupLogin> | null>(null);

  useEffect(() => {
    setEmbedded(isBearerMode());
    apiFetch<AuthStatusResponse>(isBearerMode() && !browserToken() ? '/api/auth/config' : '/api/auth/me')
      .then((res) => {
        if (res.user) router.replace('/');
        else setStatus(res);
      })
      .catch((err) => setError(err instanceof Error ? err.message : '无法读取认证配置'));
    return () => { activeLogin.current?.cancel(); activeLogin.current = null; };
  }, [router]);

  const handlePopupLogin = () => {
    setError('');
    activeLogin.current?.cancel();
    activeLogin.current = null;
    setBusy(false);
    try {
      const attempt = popupLogin();
      activeLogin.current = attempt;
      setBusy(true);
      void attempt.result.then(() => {
        if (activeLogin.current === attempt) router.replace('/');
      }).catch(err => {
        if (activeLogin.current === attempt) setError(err instanceof Error ? err.message : '认证未完成');
      }).finally(() => {
        if (activeLogin.current === attempt) { activeLogin.current = null; setBusy(false); }
      });
    } catch (err) { setError(err instanceof Error ? err.message : '无法打开认证窗口'); }
  };

  const handleDevLogin = async (persona: (typeof DEV_PERSONAS)[number]) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch('/auth/sealchat/dev-login', {
        method: 'POST',
        body: JSON.stringify(persona),
      });
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : '模拟登录失败');
    } finally {
      setBusy(false);
    }
  };

  if (!status && !error) return <p role="status">正在检查登录状态…</p>;

  return (
    <div className="min-h-dvh flex flex-col ak-drafting">
      <div className="mg-branch-ribbon" />

      <div className="flex-1 flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-5xl ak-slab overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-xl animate-fade-up">
          {/* Left: Arknights High-Contrast Magaambya Key Visual Plate */}
          <div className="lg:col-span-7 bg-[#151817] text-white p-8 sm:p-10 flex flex-col justify-between gap-8 relative overflow-hidden">
            <div className="pointer-events-none absolute top-0 right-0 w-40 h-full ak-halftone-light opacity-50" />
            <MagaambyaCompassReticle className="absolute -bottom-8 -right-8 w-44 h-44 text-[#0e8a5f]/35" />

            <div className="space-y-6 relative">
              <div className="inline-flex items-center gap-3 bg-[#232826] border border-white/15 px-3 py-1.5">
                <MagaambyaWireframeCrest className="w-10 h-6" />
                <span className="font-mono-stat text-[11px] font-bold tracking-widest text-[#42c997]">
                  MAGAAMBYA // STRENGTH OF THOUSANDS
                </span>
              </div>

              <div className="space-y-1">
                <h1 className="font-editorial text-5xl sm:text-6xl font-bold tracking-tight text-white leading-[1.02]">
                  Campus Chronicle
                </h1>
                <div className="flex items-center gap-3 pt-1">
                  <span className="h-[3px] w-10 bg-[#0e8a5f]" />
                  <span className="font-display text-2xl font-bold text-[#f0f3f0]">
                    玛甘比校园纪事
                  </span>
                </div>
              </div>

              <p className="text-sm text-[#aeb6b1] max-w-lg leading-relaxed">
                Pathfinder 2e《万千之力》玛甘比魔法学院与可扩展 TRPG 成长系统。以高可读图形化节点路径管理学业晋升、人物羁绊协力、合作研究蓝图与双周历法结算。
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/15 relative">
              <div className="border-l-2 border-[#1d5ca8] pl-3">
                <div className="font-condensed text-2xl font-bold text-white">3 + 9</div>
                <div className="text-[11px] text-[#8c9691]">学业与业余轨道</div>
              </div>
              <div className="border-l-2 border-[#d63a2f] pl-3">
                <div className="font-condensed text-2xl font-bold text-white">A–F</div>
                <div className="text-[11px] text-[#8c9691]">人际羁绊协力</div>
              </div>
              <div className="border-l-2 border-[#0e8a5f] pl-3">
                <div className="font-condensed text-2xl font-bold text-white">RULEPACK</div>
                <div className="text-[11px] text-[#8c9691]">可配置规则引擎</div>
              </div>
            </div>
          </div>

          {/* Right: Crisp White Sign-In Specification Sheet */}
          <div className="lg:col-span-5 bg-white p-7 sm:p-9 flex flex-col justify-center space-y-5">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="ak-dot-rule flex-1" />
                <span className="font-mono-stat text-[11px] font-bold text-[#6d7571]">
                  SEALCHAT ACCESS
                </span>
                <div className="ak-dot-rule flex-1" />
              </div>
              <h2 className="font-display text-xl font-bold text-[#141716] text-center">
                登录学院档案
              </h2>
            </div>

            {error && (
              <div className="text-xs text-[#ad2920] bg-[#fceae8] border border-[#efb9b5] px-3.5 py-2.5">
                {error}
              </div>
            )}

            <div className="space-y-2.5">
              <WaxSealButton
                variant="obsidian"
                size="lg"
                className="w-full"
                disabled={busy || !status?.authConfig.sealchatConfigured}
                onClick={() => {
                  if (isBearerMode()) handlePopupLogin();
                  else window.location.href = '/auth/sealchat/start';
                }}
                data-testid="sealchat-redirect-login"
              >
                <ShieldCheck className="w-4 h-4 text-[#42c997]" />
                使用 SealChat 登录
              </WaxSealButton>

              {embedded && <WaxSealButton
                variant="ghost"
                size="md"
                className="w-full"
                disabled={busy || !status?.authConfig.sealchatConfigured}
                onClick={handlePopupLogin}
              >
                <ExternalLink className="w-4 h-4 text-[#1d5ca8]" />
                弹窗模式登录（SealChat iframe）
              </WaxSealButton>}

              {embedded && <p className="text-xs text-[#6d7571]">嵌入登录需要允许弹窗。会话到期后请重新认证。</p>}
              {status && !status.authConfig.sealchatConfigured && (
                <div className="text-[11px] text-[#9b5904] bg-[#fdf2df] border-l-3 border-[#d9820b] px-3 py-2">
                  未配置 SEALCHAT_URL / SEALCHAT_CLIENT_ID / SEALCHAT_CLIENT_SECRET。
                </div>
              )}
            </div>

            {status?.authConfig.devModeEnabled && !embedded && (
              <div className="bg-[#f5f6f3] border border-[#d4d9d2] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#141716]">本地快速登入</span>
                  <span className="font-mono-stat text-[10px] font-bold px-1.5 py-0.5 bg-[#151817] text-[#42c997]">
                    DEV ONLY
                  </span>
                </div>
                <div className="space-y-1.5">
                  {DEV_PERSONAS.map((p) => (
                    <button
                      key={p.sub}
                      type="button"
                      disabled={busy}
                      onClick={() => handleDevLogin(p)}
                      data-testid={`dev-login-${p.username}`}
                      className="w-full text-left px-3 py-2 bg-white hover:bg-[#151817] hover:text-white border border-[#d4d9d2] hover:border-[#151817] text-xs font-bold transition-colors flex items-center justify-between cursor-pointer group"
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-mono-stat text-[10px] px-1.5 py-0.5 bg-[#eef0ec] text-[#141716] group-hover:bg-[#0e8a5f] group-hover:text-white">
                          {p.tag}
                        </span>
                        <span>{p.nickname}</span>
                      </span>
                      <span className="font-mono-stat text-[11px] opacity-65">@{p.username}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center font-mono-stat text-xs font-bold text-[#4e5552]">
          INITIALIZING...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
