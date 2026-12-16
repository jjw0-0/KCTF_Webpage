import { defineConfig, devices } from '@playwright/test';
import { testDatabaseUrl, testUploadDirectory } from './tests/database';

export default defineConfig({
  testDir: './tests/auth-integration', fullyParallel: false, workers: 1, timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL: 'http://127.0.0.1:3101', trace: 'retain-on-failure', channel: process.env.PLAYWRIGHT_CHANNEL },
  projects: [{ name: 'admission-kgu', use: devices['Desktop Chrome'] }],
  webServer: [
    { command: 'node tests/fixtures/kgu-service.mjs', url: 'http://127.0.0.1:7101', reuseExistingServer: false },
    { command: 'npm run dev -- --webpack --hostname 127.0.0.1 --port 3101', url: 'http://127.0.0.1:3101/login', reuseExistingServer: false, timeout: 120_000,
      env: { ADMIN_STUDENT_IDS: '202600099', MASTER_USERNAME: process.env.AUTH_TEST_MASTER_USERNAME ?? 'fixture.master@example.test', MASTER_PASSWORD: 'master-password-fixture-123', KGU_API_URL: 'http://127.0.0.1:7101', AUTH_SECRET: 'admission-test-only-session-secret-123456789', NEXTAUTH_URL: 'http://127.0.0.1:3101', DATABASE_URL: testDatabaseUrl, UPLOAD_DIR: testUploadDirectory } },
  ],
});
