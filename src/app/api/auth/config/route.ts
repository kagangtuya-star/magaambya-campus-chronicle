import { NextResponse } from 'next/server';
import { getSealChatConfig } from '@/services/auth.service';

export async function GET() {
  const cfg = getSealChatConfig();
  return NextResponse.json({ user: null, authConfig: {
    sealchatConfigured: cfg.configured, devModeEnabled: cfg.devMode, serviceOrigin: new URL(cfg.publicUrl).origin,
  } }, { headers: { 'Cache-Control': 'no-store' } });
}
