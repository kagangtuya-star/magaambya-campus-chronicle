import { NextResponse } from 'next/server';
import {
  getCurrentUser,
  getSealChatConfig,
} from '@/services/auth.service';

export async function GET() {
  const user = await getCurrentUser();
  const cfg = getSealChatConfig();
  return NextResponse.json({
    user,
    authConfig: {
      sealchatConfigured: cfg.configured,
      devModeEnabled: cfg.devMode,
    },
  }, { headers: { 'Cache-Control': 'no-store' } });
}
