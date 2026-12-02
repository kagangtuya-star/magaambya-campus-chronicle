import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const chromeChannel = process.env.PLAYWRIGHT_CHANNEL ?? 'chrome';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://127.0.0.1:3105',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npx next dev -p 3105 -H 127.0.0.1',
    url: 'http://127.0.0.1:3105/login',
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: '3105',
      PUBLIC_URL: 'http://127.0.0.1:3105',
      CAMPUS_PUBLIC_URL: 'http://127.0.0.1:3105',
      DATABASE_PATH: `./data/e2e-${randomUUID()}.db`,
      UPLOAD_DIR: './data/e2e-uploads',
      SEALCHAT_DEV_MODE: 'true',
      NEXT_DIST_DIR: '.next-e2e',
    },
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        ...(chromeChannel ? { channel: chromeChannel } : {}),
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
});
