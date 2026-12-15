import { test, expect, type APIRequestContext } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { encode } from 'next-auth/jwt';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MASTER_USER_ID } from '../../src/lib/master-account';

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: 'postgresql://kctf_test:kctf_test@127.0.0.1:5433/kctf_test' }) });
const masterUsername = process.env.AUTH_TEST_MASTER_USERNAME ?? 'fixture.master@example.test';
const credentials = { username: masterUsername, password: 'master-password-fixture-123' };
let address = 180;

async function signIn(api: APIRequestContext, values: Record<string, string>) {
  const { csrfToken } = await (await api.get('/api/auth/csrf')).json();
  return (await api.post('/api/auth/callback/credentials', {
    form: { csrfToken, ...values }, headers: { 'X-Auth-Return-Redirect': '1' },
  })).json();
}

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.51.100.${address++}` });
  await db.user.deleteMany({ where: { OR: [{ id: MASTER_USER_ID }, { email: 'collision@master.test' }] } });
  await db.user.deleteMany({ where: { loginId: '__master__' } });
  await db.user.create({ data: { id: MASTER_USER_ID, loginId: '__master__', username: '관리자', role: 'ADMIN' } });
  await db.registrationSettings.upsert({ where: { id: 'default' }, create: {}, update: { enabled: false } });
  await fetch('http://127.0.0.1:7101/test/reset');
});
test.afterAll(async () => {
  await db.registrationSettings.update({ where: { id: 'default' }, data: { enabled: true } });
  await db.user.deleteMany({ where: { OR: [{ id: MASTER_USER_ID }, { email: 'collision@master.test' }] } });
  await db.$disconnect();
});

test('one shared login form authenticates master without forwarding credentials to school or requiring registration', async ({ page }) => {
  await page.goto('/login?callbackUrl=%2Fadmin');
  await expect(page.getByRole('heading', { name: '로그인', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '마스터 로그인', exact: true })).toHaveCount(0);
  await expect(page.locator('form.auth-form')).toHaveCount(1);
  await expect(page.getByLabel('학번', { exact: true })).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `output/playwright/master-kgu-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await page.locator('#login-identity').fill(masterUsername);
  await page.getByLabel('비밀번호', { exact: true }).fill('incorrect-password-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.locator('form').getByRole('alert')).toHaveText('아이디 또는 비밀번호가 올바르지 않습니다.');
  expect((await db.user.findUnique({ where: { id: MASTER_USER_ID } }))?.role).toBe('ADMIN');
  await page.getByLabel('비밀번호', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  expect(await (await fetch('http://127.0.0.1:7101/test/requests')).json()).toEqual([]);
  const api = page.context().request;
  const session = await (await api.get('/api/auth/session')).json();
  expect(session.user).toMatchObject({ id: MASTER_USER_ID, role: 'ADMIN', registrationStatus: 'APPROVED' });
  expect(JSON.stringify(session)).not.toMatch(/master-password-fixture|masterCredentialVersion/);
  const user = await db.user.findUniqueOrThrow({ where: { id: MASTER_USER_ID }, include: { registration: true } });
  expect(user.passwordHash).toBeNull(); expect(user.email).toBeNull(); expect(user.studentId).toBeNull(); expect(user.registration).toBeNull();
  expect(user.lastLoginAt).not.toBeNull();
  expect((await api.get('/api/admin/registration')).status()).toBe(200);
  await signIn(api, credentials);
  expect((await db.user.findUniqueOrThrow({ where: { id: MASTER_USER_ID } })).instancerId).toBe(user.instancerId);
  const logs = JSON.stringify(await db.$queryRaw`SELECT * FROM audit_logs`);
  expect(logs).toContain('AUTH_LOGIN_SUCCESS');
  expect(logs).not.toContain(credentials.password);
});

test('ordinary accounts use the same form and legacy master query does not change its screen', async ({ page }) => {
  const studentId = '202600088';
  await db.user.deleteMany({ where: { studentId } });
  await db.user.create({ data: { studentId, username: 'shared_login_student', registration: { create: { studentId, status: 'APPROVED' } } } });
  try {
    await page.goto('/login?master=1');
    await expect(page.getByRole('heading', { name: '로그인', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '마스터 로그인', exact: true })).toHaveCount(0);
    await page.locator('#login-identity').fill(studentId);
    await page.getByLabel('비밀번호', { exact: true }).fill('school-password-fixture');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page).toHaveURL(/\/challenges$/);
    const api = page.context().request;
    expect((await (await api.get('/api/auth/session')).json()).user.role).toBe('USER');
    expect((await api.get('/api/admin/registration')).status()).toBe(404);
  } finally {
    await db.user.deleteMany({ where: { studentId } });
  }
});

test('nickname collisions never promote participants and other administrators cannot delete or demote master', async ({ page }) => {
  const request = page.context().request;
  const participant = await db.user.create({ data: { email: 'collision@master.test', username: masterUsername } });
  expect((await signIn(request, credentials)).url).not.toContain('error=');
  expect((await db.user.findUniqueOrThrow({ where: { id: participant.id } })).role).toBe('USER');
  expect((await db.user.findUnique({ where: { id: MASTER_USER_ID } }))?.role).toBe('ADMIN');
  await db.user.update({ where: { id: participant.id }, data: { username: 'collision_participant' } });
  await signIn(request, credentials);
  const otherAdmin = await db.user.findUniqueOrThrow({ where: { email: 'e2e-admin@example.test' } });
  const cookie = await encode({ secret: 'admission-test-only-session-secret-123456789', salt: 'authjs.session-token', token: { id: otherAdmin.id } });
  await page.context().addCookies([{ name: 'authjs.session-token', value: cookie, domain: '127.0.0.1', path: '/' }]);
  expect((await request.patch('/api/admin/users', { data: { id: MASTER_USER_ID, role: 'USER' } })).status()).toBe(400);
  expect((await request.delete(`/api/admin/users?id=${MASTER_USER_ID}`)).status()).toBe(400);
  expect((await db.user.findUniqueOrThrow({ where: { id: MASTER_USER_ID } })).role).toBe('ADMIN');
});

test('unversioned or rotated master cookies are rejected and master attempts are rate limited', async ({ page, context }) => {
  const request = page.context().request;
  await signIn(request, credentials);
  for (const masterCredentialVersion of [undefined, 'old-credential-version']) {
    const cookie = await encode({ secret: 'admission-test-only-session-secret-123456789', salt: 'authjs.session-token', token: { id: MASTER_USER_ID, masterCredentialVersion } });
    const headers = { cookie: `authjs.session-token=${cookie}` };
    expect(await (await request.get('/api/auth/session', { headers })).json()).toBeNull();
    expect((await request.get('/api/admin/registration', { headers })).status()).toBe(404);
  }
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.51.100.${address++}` });
  for (let attempt = 0; attempt < 10; attempt++) {
    expect((await signIn(request, { ...credentials, password: 'incorrect-password-123' })).url).toContain('CredentialsSignin');
  }
  expect((await signIn(request, credentials)).url).toContain('CredentialsSignin');
});

test('deleted or demoted master identities lose their sessions', async ({ request }) => {
  await signIn(request, credentials);
  await db.user.update({ where: { id: MASTER_USER_ID }, data: { role: 'USER' } });
  expect(await (await request.get('/api/auth/session')).json()).toBeNull();
  expect((await signIn(request, credentials)).url).toContain('CredentialsSignin');
  await db.user.update({ where: { id: MASTER_USER_ID }, data: { role: 'ADMIN' } });
  await signIn(request, credentials);
  await db.user.delete({ where: { id: MASTER_USER_ID } });
  expect(await (await request.get('/api/auth/session')).json()).toBeNull();
  expect((await request.get('/api/admin/registration')).status()).toBe(404);
});

test('administrator seed is idempotent and cannot take over a participant nickname', async () => {
  const loginId = '__master__';
  const seed = () => promisify(execFile)(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
    env: { ...process.env, DATABASE_URL: 'postgresql://kctf_test:kctf_test@127.0.0.1:5433/kctf_test',
      ADMIN_STUDENT_IDS: '', ADMIN_LOGIN_ID: loginId, ADMIN_LOGIN_PASSWORD: 'seed-password-fixture-123' },
  });
  await db.user.deleteMany({ where: { username: loginId } });
  try {
    await seed();
    const original = await db.user.findUniqueOrThrow({ where: { loginId } });
    await seed();
    expect((await db.user.findUniqueOrThrow({ where: { loginId } })).id).toBe(original.id);
    await db.user.delete({ where: { id: original.id } });
    const participant = await db.user.create({ data: { username: '관리자' } });
    expect(await seed().then(() => true, () => false)).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id: participant.id } })).role).toBe('USER');
    expect(await db.user.findUnique({ where: { loginId } })).toBeNull();
  } finally { await db.user.deleteMany({ where: { OR: [{ username: loginId }, { username: '관리자' }] } }); }
});
