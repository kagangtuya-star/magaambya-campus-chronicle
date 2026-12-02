'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { restoreBrowserSession } from '@/lib/browser-session';

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    restoreBrowserSession(controller.signal).then(() => {
      if (!controller.signal.aborted) setReady(true);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  if (ready) return children;
  if (failed) return <p role="alert">暂时无法验证登录状态。<button onClick={() => {
    setFailed(false); setAttempt(value => value + 1);
  }}>重试</button></p>;
  return <p role="status">正在检查登录状态…</p>;
}
