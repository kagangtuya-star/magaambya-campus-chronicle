'use client';

import { useEffect, type ReactNode } from 'react';
import { clearBrowserSession } from '@/lib/browser-session';

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const clear = () => clearBrowserSession();
    window.addEventListener('pagehide', clear);
    return () => { window.removeEventListener('pagehide', clear); clear(); };
  }, []);
  return children;
}
