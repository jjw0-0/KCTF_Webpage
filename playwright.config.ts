import { defineConfig, devices } from '@playwright/test';
import { testDatabaseUrl, testUploadDirectory } from './tests/database';

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const webServerCommand = process.env.PLAYWRIGHT_WEB_SERVER_COMMAND
  ?? `npm run dev -- --webpack --hostname 127.0.0.1 --port ${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox-accessibility', testMatch: 'accessibility.spec.ts', use: devices['Desktop Firefox'] },
    { name: 'webkit-accessibility', testMatch: 'accessibility.spec.ts', use: devices['Desktop Safari'] },
  ],
  webServer: {
    command: webServerCommand,
    url: `http://127.0.0.1:${port}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NEXTAUTH_URL: `http://127.0.0.1:${port}`,
      AUTH_SECRET: 'e2e-secret-keep-out-of-production-123',
      MASTER_USERNAME: 'e2e_admin', MASTER_PASSWORD: 'e2e-password-123',
      UPLOAD_DIR: testUploadDirectory,
      DATABASE_URL: testDatabaseUrl,
    },
  },
});
