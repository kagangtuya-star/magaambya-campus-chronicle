import { NextResponse } from 'next/server';
import {
  getCurrentUserFromCookies,
  getSealChatConfig,
} from '@/services/auth.service';

export async function GET() {
  const user = await getCurrentUserFromCookies();
  const cfg = getSealChatConfig();
  return NextResponse.json({
    user,
    authConfig: {
      sealchatConfigured: cfg.configured,
      devModeEnabled: cfg.devMode,
    },
  });
}
