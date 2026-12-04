import { test, expect, type APIRequestContext } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { createHash } from 'node:crypto';

// Always use the isolated fixture DB, never .env or the development competition database.
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: 'postgresql://kctf_test:kctf_test@127.0.0.1:5433/kctf_test' }) });
const school = (studentId = '202600001', password = 'school-password-fixture') => ({ studentId, password });
const provider = process.env.AUTH_TEST_PROVIDER ?? 'local';
let address = 20;

async function signIn(api: APIRequestContext, credentials: Record<string, string>) {
  const csrf = await (await api.get('/api/auth/csrf')).json();
  const response = await api.post('/api/auth/callback/credentials', { form: { csrfToken: csrf.csrfToken, ...credentials }, headers: { 'X-Auth-Return-Redirect': '1' } });
  return response.json();
}
async function admin(api: APIRequestContext) {
  if (provider === 'kgu') {
    const login = await (await api.post('/api/kgu/login', { data: school('202600099') })).json();
    const { ticket } = login.next === 'nickname'
      ? await (await api.post('/api/kgu/complete', { data: { username: 'admission_admin' } })).json()
      : login;
    // Test fixture promotion only: account creation and authentication use the public KGU flow.
    await db.user.update({ where: { studentId: '202600099' }, data: { role: 'ADMIN' } });
    await signIn(api, { ticket });
  } else {
    await signIn(api, { email: 'e2e-admin@example.test', password: 'e2e-password-123' });
  }
  expect((await (await api.get('/api/auth/session')).json()).user.role).toBe('ADMIN');
}
async function settings(api: APIRequestContext, values: object = {}) {
  const response = await api.patch('/api/admin/registration', { data: { action: 'settings', enabled: true, startsAt: null, endsAt: null, approval: 'NONE', programId: null, ...values } });
  expect(response.status(), await response.text()).toBe(200);
}

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.51.100.${address++}` });
  await db.schoolLoginTicket.deleteMany();
  await db.registrationApplication.deleteMany();
  await db.registeredStudent.deleteMany();
  await db.user.deleteMany({ where: { OR: [{ studentId: { not: null } }, { email: { endsWith: '@admission.test' } }] } });
  await db.registrationSettings.upsert({ where: { id: 'default' }, create: {}, update: { enabled: true, startsAt: null, endsAt: null, approval: 'NONE', programId: null } });
  await fetch('http://127.0.0.1:7101/test/reset');
});
test.afterAll(async () => { await db.$disconnect(); });

test('profile nickname edits support keyboard, optimistic saving, rollback and both themes', async ({ page }) => {
  const api = page.context().request;
  if (provider === 'kgu') {
    await api.post('/api/kgu/login', { data: school() });
    const { ticket } = await (await api.post('/api/kgu/complete', { data: { username: 'inline_profile' } })).json();
    await signIn(api, { ticket });
  } else {
    const credentials = { email: 'profile@admission.test', username: 'inline_profile', password: 'profile-password-fixture' };
    expect((await api.post('/api/register', { data: credentials })).status()).toBe(201);
    await signIn(api, credentials);
  }
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: '설정', exact: true })).toHaveCount(0);
  const edit = page.getByRole('button', { name: '닉네임 수정', exact: true });
  const input = page.getByRole('textbox', { name: '닉네임', exact: true });
  await edit.click(); await expect(input).toBeFocused();
  await input.fill('취소할 닉네임'); await input.press('Escape');
  await expect(page.getByRole('heading', { name: 'inline_profile', exact: true })).toBeVisible();
  await expect(edit).toBeFocused();
  await edit.click(); await input.fill('클릭 취소');
  await page.getByRole('button', { name: '닉네임 수정 취소' }).click();
  expect((await (await api.get('/api/auth/session')).json()).user.username).toBe('inline_profile');

  let release!: () => void;
  let received!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { received = resolve; });
  await page.route('**/api/profile/nickname', async (route) => { received(); await pending; await route.continue(); });
  await edit.click(); await input.fill('새 프로필 이름'); await input.press('Enter');
  try {
    await started;
    await expect(page.getByRole('heading', { name: '새 프로필 이름', exact: true })).toBeVisible();
    await expect(edit).toBeDisabled();
    expect((await (await api.get('/api/auth/session')).json()).user.username).toBe('inline_profile');
  } finally { release(); }
  await expect(page.getByRole('status')).toHaveText('닉네임을 변경했습니다.');
  await expect(page.getByRole('navigation', { name: '계정 및 화면 설정' }).getByRole('link', { name: '새 프로필 이름', exact: true })).toBeVisible();
  const session = await (await api.get('/api/auth/session')).json();
  expect(session.user.username).toBe('새 프로필 이름'); expect(session.user.name).toBe('새 프로필 이름');
  await page.unroute('**/api/profile/nickname');

  await page.route('**/api/profile/nickname', (route) => route.fulfill({ status: 409, json: { error: '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.' } }));
  await edit.click(); await input.fill('사용 중인 이름');
  await page.getByRole('button', { name: '닉네임 저장' }).click();
  await expect(page.locator('#profile-nickname-error')).toContainText('이미 사용 중인 닉네임');
  await expect(page.getByRole('heading', { name: '새 프로필 이름', exact: true })).toBeVisible();
  expect((await (await api.get('/api/auth/session')).json()).user.username).toBe('새 프로필 이름');
  await page.unroute('**/api/profile/nickname');
  await edit.click(); await input.fill('abcdefghijklmnopqrstuvwx');
  await page.getByRole('button', { name: '닉네임 저장' }).click();
  await expect(page.getByRole('status')).toHaveText('닉네임을 변경했습니다.');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `output/playwright/profile-${provider}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await edit.click(); await expect(input).toBeFocused();
  await page.screenshot({ path: `output/playwright/profile-${provider}-editing-mobile.png`, fullPage: true, animations: 'disabled' });
  await input.press('Escape');
  await page.getByRole('button', { name: '화면 모드 전환' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: `output/playwright/profile-${provider}-dark-mobile.png`, fullPage: true, animations: 'disabled' });
});

test('administrator can manage settings and manual student IDs; anonymous writes fail', async ({ page, request }) => {
  expect((await request.patch('/api/admin/registration', { data: { action: 'settings' } })).status()).toBe(404);
  await admin(request);
  expect((await request.patch('/api/admin/registration', { data: { action: 'settings', enabled: true, startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-01T00:00:00Z', approval: 'NONE', programId: null } })).status()).toBe(400);
  expect((await request.post('/api/admin/registration', { data: { studentId: '202600001' } })).status()).toBe(200);
  expect(await db.registeredStudent.count()).toBe(1);
  expect((await request.delete('/api/admin/registration', { data: { studentId: '202600001' } })).status()).toBe(200);
  expect(await db.registeredStudent.count()).toBe(0);
  await admin(page.context().request);
  await page.goto('/admin');
  await page.getByRole('button', { name: '가입 관리', exact: true }).click();
  await expect(page.getByRole('heading', { name: '가입 설정', exact: true })).toBeVisible();
  if (provider === 'local') await expect(page.getByText('조건에 맞는 가입 신청이 없습니다.')).toBeVisible();
  await page.getByRole('button', { name: '가입 승인 방식', exact: true }).click();
  if (provider === 'kgu') {
    await page.getByRole('option', { name: '자동 — BARUN 참여승인 확인' }).click();
    await page.getByLabel('비교과 프로그램 ID').fill('15269');
  } else {
    await expect(page.getByRole('option', { name: '자동 — BARUN 참여승인 확인' })).toHaveCount(0);
    await page.getByRole('option', { name: '수동 — 관리자 승인' }).click();
  }
  await page.getByRole('button', { name: '가입 설정 저장' }).click();
  await expect(page.getByRole('status')).toHaveText('저장했습니다.');
  await expect.poll(async () => (await db.registrationSettings.findUniqueOrThrow({ where: { id: 'default' } })).approval).toBe(provider === 'kgu' ? 'AUTO' : 'MANUAL');
  const fixture = await db.registrationApplication.create({ data: { studentId: '202600009', realName: '테스트 신청자' } });
  await page.getByRole('button', { name: '새로고침', exact: true }).click();
  const row = page.getByRole('listitem').filter({ hasText: '202600009' });
  await row.getByRole('button', { name: '승인', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '승인', exact: true }).click();
  await expect.poll(async () => (await db.registrationApplication.findUniqueOrThrow({ where: { id: fixture.id } })).status).toBe('APPROVED');
  await row.getByRole('button', { name: '승인 취소', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '승인 취소', exact: true }).click();
  await expect.poll(async () => (await db.registrationApplication.findUniqueOrThrow({ where: { id: fixture.id } })).status).toBe('REVOKED');
  expect((await request.patch('/api/admin/registration', { headers: { Origin: 'https://attacker.invalid' }, data: { action: 'settings' } })).status()).toBe(403);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo({ top: 0, behavior: 'instant' }); });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('button', { name: '가입 설정 저장' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `output/playwright/registration-${provider}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await page.getByRole('button', { name: '화면 모드 전환' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
  await page.waitForTimeout(500); // Let the existing theme transition finish before inspecting colors.
  await page.screenshot({ path: `output/playwright/registration-${provider}-dark-mobile.png`, fullPage: true, animations: 'disabled' });
});

test.describe('local admission', () => {
  test.skip(provider !== 'local');
  test('manual approval gates login, revocation invalidates live sessions, existing users survive registration closure', async ({ playwright, request }) => {
    await admin(request);
    await settings(request, { approval: 'MANUAL' });
    const player = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.150' } });
    try {
      const credentials = { email: 'manual@admission.test', username: 'manual_player', password: 'local-password-fixture' };
      expect((await player.post('/api/register', { data: credentials })).status()).toBe(201);
      const denied = await signIn(player, credentials);
      expect(denied.url).toContain('registration_pending');
      const application = await db.registrationApplication.findFirstOrThrow({ where: { user: { email: credentials.email } } });
      expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'APPROVED' } })).status()).toBe(200);
      await settings(request, { enabled: false, endsAt: '2020-01-01T00:00:00Z' });
      await signIn(player, credentials);
      expect((await (await player.get('/api/auth/session')).json()).user.registrationStatus).toBe('APPROVED');
      expect((await player.post('/api/register', { data: { ...credentials, email: 'closed@admission.test', username: 'closed_player' } })).status()).toBe(403);
      expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'REVOKED' } })).status()).toBe(200);
      for (const url of ['/api/instances', '/api/challenges/e2e-markdown/file']) expect((await player.get(url)).status()).toBe(403);
      expect((await player.post('/api/challenges/e2e-markdown/submit', { data: { flag: 'KCTF{e2e_signal}' } })).status()).toBe(403);
      expect((await signIn(player, credentials)).url).toContain('registration_revoked');
    } finally { await player.dispose(); }
  });
  test('local mode rejects automatic approval and school login', async ({ request }) => {
    await admin(request);
    expect((await request.patch('/api/admin/registration', { data: { action: 'settings', enabled: true, startsAt: null, endsAt: null, approval: 'AUTO', programId: 15269 } })).status()).toBe(400);
    expect((await request.post('/api/kgu/login', { data: school() })).status()).toBe(404);
  });
});

test.describe('KGU admission', () => {
  test.skip(provider !== 'kgu');
  test('school login replaces registration, defaults to the real name and supports Korean nickname changes', async ({ page }) => {
    await page.goto('/register');
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.context().request.post('/api/register', { data: { email: 'bypass@admission.test', username: 'bypass', password: 'password-fixture' } })).status()).toBe(403);
    await page.getByLabel('학번 또는 아이디', { exact: true }).fill('202600001');
    await page.getByLabel('비밀번호', { exact: true }).fill('school-password-fixture');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page).toHaveURL(/\/nickname$/);
    await expect(page.getByText('닉네임을 입력하지 않으면 본인의 이름으로 설정됩니다.', { exact: false })).toBeVisible();
    await page.screenshot({ path: 'output/playwright/nickname-kgu.png', fullPage: true });
    await page.getByRole('button', { name: '가입 완료' }).click();
    await expect(page).toHaveURL(/\/challenges$/);
    const user = await db.user.findUniqueOrThrow({ where: { studentId: '202600001' } });
    expect(user.username).toBe('홍길동'); expect(user.passwordHash).toBeNull(); expect(user.email).toBeNull();
    const session = await (await page.context().request.get('/api/auth/session')).json();
    expect(JSON.stringify(session)).not.toMatch(/school-password-fixture|DO-NOT-PERSIST|studentId|realName/);
    const persisted = { user, applications: await db.registrationApplication.findMany(), tickets: await db.schoolLoginTicket.findMany(), logs: await db.$queryRaw`SELECT * FROM audit_logs` };
    expect(JSON.stringify(persisted)).not.toMatch(/school-password-fixture|DO-NOT-PERSIST/);
    const submission = await page.context().request.post('/api/challenges/e2e-markdown/submit', { data: { flag: 'KCTF{e2e_signal}' } });
    expect(submission.status()).toBe(200);
    expect(await submission.json()).toMatchObject({ correct: true });
    await page.goto('/scoreboard');
    await expect(page.getByRole('navigation', { name: '계정 및 화면 설정' }).getByRole('link', { name: '홍길동', exact: true })).toBeVisible();
    // A correct submission revalidates the scoreboard in the background; request the refreshed result.
    await expect.poll(async () => {
      await page.reload();
      return page.getByRole('region', { name: '참가자 순위' }).getByRole('link', { name: '홍길동', exact: true }).isVisible();
    }).toBe(true);
    await page.goto('/profile');
    await page.getByRole('button', { name: '닉네임 수정', exact: true }).click();
    await page.getByLabel('닉네임', { exact: true }).fill('한글 닉네임');
    await page.getByRole('button', { name: '닉네임 저장' }).click();
    await expect(page.getByRole('heading', { name: '한글 닉네임', exact: true })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('닉네임을 변경했습니다.');
    const updatedSession = await (await page.context().request.get('/api/auth/session')).json();
    expect(updatedSession.user.username).toBe('한글 닉네임');
    expect(updatedSession.user.name).toBe('한글 닉네임');
    await page.goto('/scoreboard');
    await expect(page.getByRole('region', { name: '참가자 순위' }).getByRole('link', { name: '한글 닉네임', exact: true })).toBeVisible();
  });
  test('KGU login has no administrator password bypass and role changes retain the same school login', async ({ page, request, playwright }) => {
    await page.goto('/login?admin=1');
    await expect(page.getByLabel('학번 또는 아이디', { exact: true })).toBeVisible();
    await expect(page.getByLabel('이메일', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: '관리자 로그인' })).toHaveCount(0);
    expect((await signIn(request, { email: 'e2e-admin@example.test', password: 'e2e-password-123' })).url).toContain('CredentialsSignin');
    expect(await (await request.get('/api/auth/session')).json()).toBeNull();
    await admin(request);
    const ordinary = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101' });
    try {
      await ordinary.post('/api/kgu/login', { data: school() });
      const { ticket } = await (await ordinary.post('/api/kgu/complete', { data: { username: '일반 사용자' } })).json();
      await signIn(ordinary, { ticket });
      expect((await (await ordinary.get('/api/auth/session')).json()).user.role).toBe('USER');
      expect((await ordinary.get('/api/admin/registration')).status()).toBe(404);
      const administrator = await db.user.findUniqueOrThrow({ where: { studentId: '202600099' } });
      expect(administrator.passwordHash).toBeNull(); expect(administrator.email).toBeNull();
      await db.registrationApplication.update({ where: { studentId: '202600099' }, data: { status: 'REVOKED' } });
      expect((await request.get('/api/instances')).status()).toBe(403);
      expect((await request.post('/api/kgu/login', { data: school('202600099') })).status()).toBe(403);
    } finally { await ordinary.dispose(); }
  });
  test('automatic approval checks exact BARUN participation; manual IDs skip BARUN but still require identity', async ({ request, playwright }) => {
    await admin(request); await settings(request, { approval: 'AUTO', programId: 15269 });
    const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.151' } });
    try {
      const positive = await student.post('/api/kgu/login', { data: school() });
      expect((await positive.json()).next).toBe('nickname');
      expect((await db.registrationApplication.findUniqueOrThrow({ where: { studentId: '202600001' } })).status).toBe('APPROVED');
      const verifiedCalls = await (await fetch('http://127.0.0.1:7101/test/requests')).json();
      expect(verifiedCalls.some((item: { path: string }) => item.path === '/v1/students/barun/programs/15269/application')).toBe(true);
      expect((await (await student.post('/api/kgu/login', { data: school('202600003') })).json()).next).toBe('pending');
      expect(await db.user.count({ where: { studentId: '202600003' } })).toBe(0);
      expect((await request.post('/api/admin/registration', { data: { studentId: '202600003' } })).status()).toBe(200);
      await fetch('http://127.0.0.1:7101/test/reset');
      expect((await student.post('/api/kgu/login', { data: school('202600003', 'wrong-school-password') })).status()).toBe(401);
      expect((await (await student.post('/api/kgu/login', { data: school('202600003') })).json()).next).toBe('nickname');
      const calls = await (await fetch('http://127.0.0.1:7101/test/requests')).json();
      expect(calls.filter((item: { path: string }) => item.path.includes('/barun/'))).toHaveLength(0);
      const completed = await student.post('/api/kgu/complete', { data: { username: '면제 학생' } });
      const { ticket } = await completed.json();
      await signIn(student, { ticket });
      await settings(request, { enabled: false, approval: 'AUTO', programId: 15269, endsAt: '2020-01-01T00:00:00Z' });
      const existing = await student.post('/api/kgu/login', { data: school('202600003') });
      expect((await existing.json()).next).toBe('login');
      expect((await student.post('/api/kgu/login', { data: school('202600002') })).status()).toBe(403);
    } finally { await student.dispose(); }
  });
  test('nickname conflicts, ticket replay, expired tickets and approval changes cannot bypass admission', async ({ request, playwright }) => {
    const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.152' } });
    try {
      await student.post('/api/kgu/login', { data: school() });
      const complete = await student.post('/api/kgu/complete', { data: { username: 'e2e_player' } });
      expect(complete.status()).toBe(409);
      const result = await (await student.post('/api/kgu/complete', { data: { username: '새 학생' } })).json();
      await signIn(student, { ticket: result.ticket });
      expect((await signIn(student, { ticket: result.ticket })).url).toContain('CredentialsSignin');
      const hash = createHash('sha256').update(result.ticket).digest('hex');
      expect(await db.schoolLoginTicket.count({ where: { tokenHash: hash } })).toBe(0);
      await admin(request);
      const application = await db.registrationApplication.findUniqueOrThrow({ where: { studentId: '202600001' } });
      expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'REVOKED' } })).status()).toBe(200);
      expect((await student.get('/api/instances')).status()).toBe(403);
      expect((await student.post('/api/kgu/login', { data: school() })).status()).toBe(403);
      await student.post('/api/kgu/login', { data: school('202600002') });
      await db.schoolLoginTicket.updateMany({ data: { expiresAt: new Date(0) } });
      expect((await student.post('/api/kgu/complete', { data: { username: '만료' } })).status()).toBe(401);
    } finally { await student.dispose(); }
  });
  test('KGU manual admission persists requests and rejects access until approved; school errors stay safe', async ({ request, playwright, page }) => {
    await admin(request); await settings(request, { approval: 'MANUAL' });
    const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.153' } });
    try {
      expect((await (await student.post('/api/kgu/login', { data: school() })).json()).next).toBe('pending');
      const application = await db.registrationApplication.findUniqueOrThrow({ where: { studentId: '202600001' } });
      expect(application.status).toBe('PENDING');
      expect((await student.post('/api/kgu/complete', { data: { username: '불가' } })).status()).toBe(401);
      expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'REJECTED' } })).status()).toBe(200);
      expect((await student.post('/api/kgu/login', { data: school() })).status()).toBe(403);
      expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'APPROVED' } })).status()).toBe(200);
      expect((await (await student.post('/api/kgu/login', { data: school() })).json()).next).toBe('nickname');
      await settings(request, { enabled: false });
      expect((await student.post('/api/kgu/complete', { data: { username: '기간 후' } })).status()).toBe(403);
      const failure = await student.post('/api/kgu/login', { data: school('202600004') });
      expect(failure.status()).toBe(503); expect(await failure.text()).not.toContain('upstream-private-detail');
      await settings(request, { approval: 'AUTO', programId: 15269 });
      await page.goto('/login');
      await expect(page.getByRole('link', { name: '비교과 프로그램 확인' })).toHaveAttribute('href', 'https://barun.kyonggi.ac.kr/ko/job/program/program/list/view/15269');
      await expect(page.getByText('입력하신 비밀번호는 학생 본인 인증', { exact: false })).toBeVisible();
      await page.screenshot({ path: 'output/playwright/login-kgu.png', fullPage: true });
    } finally { await student.dispose(); }
  });
  test('a policy change during BARUN lookup cannot grant admission using the old policy', async ({ request, playwright }) => {
    await admin(request); await settings(request, { approval: 'AUTO', programId: 15269 });
    const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.154' } });
    try {
      const attempt = student.post('/api/kgu/login', { data: school('202600006') });
      await expect.poll(async () => (await (await fetch('http://127.0.0.1:7101/test/requests')).json()).some((item: { path: string }) => item.path.includes('/barun/'))).toBe(true);
      await settings(request, { approval: 'MANUAL' });
      expect((await attempt).status()).toBe(409);
      expect(await db.registrationApplication.count({ where: { studentId: '202600006' } })).toBe(0);
      expect(await db.schoolLoginTicket.count()).toBe(0);
      // The pre-existing local account and its credential remain present in KGU mode.
      const legacy = await db.user.findUniqueOrThrow({ where: { email: 'e2e@example.test' } });
      expect(legacy.passwordHash).toBeTruthy();
      expect((await signIn(student, { email: legacy.email!, password: 'e2e-password-123' })).url).toContain('CredentialsSignin');
    } finally { await student.dispose(); }
  });
});
