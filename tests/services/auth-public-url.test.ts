import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publicOrigin, publicUrl } from '@/lib/auth-policy';
import { getSealChatConfig } from '@/services/auth.service';

beforeEach(() => {
  vi.stubEnv('CAMPUS_PUBLIC_URL', '');
  vi.stubEnv('PUBLIC_URL', '');
  vi.stubEnv('PORT', '3000');
});

afterEach(() => vi.unstubAllEnvs());

describe('application-specific authentication address', () => {
  it('overrides another site inherited through PUBLIC_URL for both popup and callback', () => {
    vi.stubEnv('PUBLIC_URL', 'http://localhost:5174');
    vi.stubEnv('CAMPUS_PUBLIC_URL', 'http://127.0.0.1:3000/');
    expect(publicUrl()).toBe('http://127.0.0.1:3000');
    expect(publicOrigin()).toBe('http://127.0.0.1:3000');
    expect(getSealChatConfig().publicUrl).toBe(publicUrl());
    expect(getSealChatConfig().redirectUri).toBe('http://127.0.0.1:3000/auth/sealchat/callback');
    expect(getSealChatConfig().secureCookie).toBe(false);
  });

  it.each(['https://campus-a.example', 'https://campus-b.example'])('keeps %s independent of the other site', (origin) => {
    vi.stubEnv('PUBLIC_URL', 'https://other-site.example');
    vi.stubEnv('CAMPUS_PUBLIC_URL', `${origin}/`);
    expect(publicUrl()).toBe(origin);
    expect(getSealChatConfig().redirectUri).toBe(`${origin}/auth/sealchat/callback`);
    expect(getSealChatConfig().secureCookie).toBe(true);
  });

  it('preserves the legacy public URL when no application-specific value is set', () => {
    vi.stubEnv('PUBLIC_URL', 'https://legacy.example/');
    expect(publicUrl()).toBe('https://legacy.example');
    expect(getSealChatConfig().publicUrl).toBe(publicUrl());
  });

  it('uses the listening port when neither public URL is configured', () => {
    vi.stubEnv('PORT', '8080');
    expect(publicUrl()).toBe('http://localhost:8080');
    expect(getSealChatConfig().redirectUri).toBe('http://localhost:8080/auth/sealchat/callback');
  });
});
