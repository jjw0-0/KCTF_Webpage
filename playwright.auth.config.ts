import { defineConfig, devices } from '@playwright/test';

const provider = process.env.AUTH_TEST_PROVIDER ?? 'local';
if (!['local', 'kgu'].includes(provider)) throw new Error('AUTH_TEST_PROVIDER must be local or kgu');
export default defineConfig({
  testDir: './tests/auth-integration', fullyParallel: false, workers: 1, timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:3101', trace: 'retain-on-failure' },
  projects: [{ name: `admission-${provider}`, use: devices['Desktop Chrome'] }],
  webServer: [
    { command: 'node tests/fixtures/kgu-service.mjs', url: 'http://127.0.0.1:7101', reuseExistingServer: false },
    { command: 'npm run dev -- --webpack --hostname 127.0.0.1 --port 3101', url: 'http://127.0.0.1:3101/login', reuseExistingServer: false, timeout: 120_000,
      env: { AUTH_PROVIDER: provider, MASTER_USERNAME: 'fixture.master@example.test', MASTER_PASSWORD: 'master-password-fixture-123', KGU_API_URL: 'http://127.0.0.1:7101', AUTH_SECRET: 'admission-test-only-session-secret-123456789', NEXTAUTH_URL: 'http://127.0.0.1:3101', DATABASE_URL: 'postgresql://kctf_test:kctf_test@127.0.0.1:5433/kctf_test' } },
  ],
});
