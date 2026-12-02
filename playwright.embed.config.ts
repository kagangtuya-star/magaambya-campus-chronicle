import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/embed',
  workers: 1,
  timeout: 90_000,
  use: {
    ...devices['Desktop Chrome'],
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    launchOptions: { args: ['--test-third-party-cookie-phaseout'] },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node tests/embed/fixture.mjs',
      url: 'http://127.0.0.1:3206/health',
      reuseExistingServer: false,
    },
    {
      command: 'node node_modules/next/dist/bin/next dev -p 3205 -H 127.0.0.1',
      url: 'http://127.0.0.1:3205/login',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        PUBLIC_URL: 'http://127.0.0.1:3205',
        SEALCHAT_URL: 'http://127.0.0.1:3206',
        SEALCHAT_CLIENT_ID: 'scc_browser_test',
        SEALCHAT_CLIENT_SECRET: 'scs_browser_test',
        SEALCHAT_DEV_MODE: 'false',
        SESSION_SECRET: 'browser-test-secret-not-for-production',
        DATABASE_PATH: './test-results/embed-session.db',
      },
    },
  ],
});
