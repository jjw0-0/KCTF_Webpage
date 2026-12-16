import { test, expect, type APIRequestContext } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { testDatabaseUrl } from '../database';

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl }) });
const school = (loginId = '202600001', password = 'school-password-fixture') => ({ loginId, password });
let address = 20;

async function signIn(api: APIRequestContext, credentials: Record<string, string>) {
  const { csrfToken } = await (await api.get('/api/auth/csrf')).json();
  return (await api.post('/api/auth/callback/credentials', {
    form: { csrfToken, ...credentials }, headers: { 'X-Auth-Return-Redirect': '1' },
  })).json();
}
async function schoolSignIn(api: APIRequestContext, loginId = '202600001') {
  const response = await api.post('/api/kgu/login', { data: school(loginId) });
  expect(response.status()).toBe(200);
  const login = await response.json();
  expect(login.next).toBe('login');
  expect((await signIn(api, { ticket: login.ticket })).url).not.toContain('error=');
}
async function admin(api: APIRequestContext) {
  await signIn(api, { username: process.env.AUTH_TEST_MASTER_USERNAME ?? 'fixture.master@example.test', password: 'master-password-fixture-123' });
  expect((await (await api.get('/api/auth/session')).json()).user.role).toBe('ADMIN');
}
async function settings(api: APIRequestContext, values: object = {}) {
  const response = await api.patch('/api/admin/registration', {
    data: { action: 'settings', enabled: true, startsAt: null, endsAt: null, approval: 'NONE', programId: null, ...values },
  });
  expect(response.status(), await response.text()).toBe(200);
}

test.beforeEach(async ({ context }) => {
  await db.user.upsert({ where: { loginId: '__master__' },
    create: { loginId: '__master__', username: '관리자', role: 'ADMIN' }, update: {} });
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.51.100.${address++}` });
  await db.schoolLoginTicket.deleteMany();
  await db.registrationApplication.deleteMany();
  await db.user.deleteMany({ where: { studentId: { not: null } } });
  await db.registrationSettings.upsert({ where: { id: 'default' }, create: {}, update: { enabled: true, startsAt: null, endsAt: null, approval: 'NONE', programId: null } });
  await fetch('http://127.0.0.1:7101/test/reset');
});
test.afterAll(async () => { await db.$disconnect(); });

test('admins can hide and republish a challenge without losing solves or attachments', async ({ page, request }) => {
  await admin(page.request);
  await schoolSignIn(request);
  const { user } = await (await request.get('/api/auth/session')).json();
  await page.goto('/admin');
  await page.getByRole('button', { name: '문제 추가하기' }).click();
  const title = 'Visibility fixture';
  const flag = 'fixture-answer';
  const visibility = page.getByRole('checkbox', { name: '문제 공개' });
  await expect(visibility).toBeChecked();
  await visibility.press('Space');
  await page.locator('input[name="title"]').fill(title);
  await page.locator('input[name="flag"]').fill(flag);
  await page.locator('#challenge-description-input').fill('Visibility description');
  await page.locator('input[name="challengeFile"]').setInputFiles({
    name: 'fixture.txt', mimeType: 'text/plain', buffer: Buffer.from('attachment'),
  });
  await expect(page.locator('#challenge-editor :invalid')).toHaveCount(0);
  const created = page.waitForResponse('**/api/admin/challenges', { timeout: 15_000 });
  await page.getByRole('button', { name: '문제 만들기' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { challengeId } = await response.json();
  const path = `/api/admin/challenges/${challengeId}`;
  const submit = () => request.post(`/api/challenges/${challengeId}/submit`, { data: { flag } });
  const file = `/api/challenges/${challengeId}/file`;
  const board = `/challenges?challenge=${challengeId}`;
  const row = page.getByRole('article').filter({ hasText: title });
  const publish = row.getByRole('button', { name: '공개하기' });
  const hide = row.getByRole('button', { name: '숨기기' });
  try {
    await expect(page.locator('#challenge-editor')).toHaveCount(0);
    await expect(publish).toBeEnabled();
    expect((await request.patch(path, { data: { visible: true } })).status()).toBe(404);
    expect((await page.request.patch(path, { data: { visible: 'false' } })).status()).toBe(400);
    expect((await page.request.patch(path, { data: { visible: true, points: 1 } })).status()).toBe(400);
    expect((await page.request.patch(path, { headers: { Origin: 'https://example.invalid' }, data: { visible: true } })).status()).toBe(403);
    expect((await request.get(file)).status()).toBe(404);
    expect((await page.request.get(file)).status()).toBe(200);
    expect((await submit()).status()).toBe(404);

    await publish.click();
    await expect(hide).toBeEnabled();
    expect(await (await request.get(board)).text()).toContain(title);
    expect(await (await request.get(file)).text()).toBe('attachment');
    expect(await (await submit()).json()).toMatchObject({ correct: true, alreadySolved: false, points: 100 });
    await page.reload();
    await expect(row).toContainText('1 SOLVES');
    await page.setViewportSize({ width: 390, height: 840 });
    expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await hide.click();
    await expect(publish).toBeEnabled();
    await page.reload();
    await expect(row.getByText('숨김', { exact: true })).toBeVisible();
    await row.getByRole('button', { name: '수정' }).click();
    await expect(visibility).not.toBeChecked();
    await page.locator('input[name="author"]').fill('Fixture');
    await page.getByRole('button', { name: '문제 저장' }).click();
    await expect(page.locator('#challenge-editor')).toHaveCount(0);
    for (const address of [board, '/profile', `/users/${user.id}`, '/archive/kctf-2026']) {
      const result = await request.get(address);
      expect(result.status()).toBe(200);
      expect(await result.text()).not.toContain(title);
    }
    expect((await request.get(file)).status()).toBe(404);
    expect((await submit()).status()).toBe(404);
    await publish.click();
    await expect(hide).toBeEnabled();
    expect(await (await request.get(file)).text()).toBe('attachment');
    expect(await (await submit()).json()).toMatchObject({ alreadySolved: true, points: 100 });
    expect(await (await request.get('/profile')).text()).toContain(title);
  } finally {
    expect((await page.request.delete(path)).ok()).toBe(true);
  }
});

test('a hidden prerequisite keeps earned access but withholds instance details', async ({ page, request }) => {
  await schoolSignIn(page.request);
  await admin(request);
  const { user } = await (await page.request.get('/api/auth/session')).json();
  const { ctfId, categoryId } = await db.challenge.findUniqueOrThrow({ where: { id: 'e2e-instance' } });
  const base = { ctfId, categoryId, points: 80, description: 'Fixture', isVisible: true };
  const challenge = await db.challenge.create({ data: {
    ...base, title: 'Prerequisite fixture', flag: 'answer', usesVm: true, deploymentStatus: 'READY', instanceSlug: 'visibility-test',
  } });
  const followUp = await db.challenge.create({ data: { ...base, title: 'Follow-up fixture', prerequisiteIds: [challenge.id] } });
  const ownerKey = `user:${user.id}`;
  try {
    await db.challengeInstance.create({ data: {
      userId: user.id, ownerKey, challengeId: challenge.id, instanceSlug: 'visibility-test',
      url: 'https://instance.example.test', token: 'visibility-runtime', accessToken: 'visibility-access',
      expiresAt: new Date(Date.now() + 3600_000),
    } });
    const path = `/api/admin/challenges/${challenge.id}`;
    const board = `/challenges?challenge=${challenge.id}`;
    const dependent = page.getByRole('button', { name: /^Follow-up fixture,/ });
    await page.goto('/challenges');
    await expect(dependent).toBeDisabled();
    const solve = await page.request.post(`/api/challenges/${challenge.id}/submit`, { data: { flag: 'answer' } });
    expect(await solve.json()).toMatchObject({ correct: true, points: 80 });
    expect((await request.patch(path, { data: { visible: false } })).status()).toBe(200);
    await page.goto(board);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(challenge.title)).toHaveCount(0);
    await expect(dependent).toBeEnabled();
    expect(await (await page.request.get('/api/instances')).json()).toEqual({ instance: { hidden: true } });
    expect((await page.request.post('/api/instances', { data: { challengeId: challenge.id } })).status()).toBe(404);
    await page.goto('/profile');
    await expect(page.locator('.profile-record')).toContainText('80 PTS');
    await expect(page.getByText(challenge.title)).toHaveCount(0);
    expect((await request.patch(path, { data: { visible: true } })).status()).toBe(200);
    await page.goto(board);
    await expect(page.getByRole('dialog', { name: challenge.title })).toBeVisible();
    await expect(page.getByRole('button', { name: '종료', exact: true })).toBeVisible();
  } finally {
    await db.challengeInstance.deleteMany({ where: { ownerKey } });
    await db.challenge.deleteMany({ where: { id: { in: [challenge.id, followUp.id] } } });
  }
});

test('profile nickname edits support keyboard, confirmed saving, retry and both themes', async ({ page }) => {
  const api = page.context().request;
  await schoolSignIn(api);
  expect((await api.patch('/api/profile/nickname', { data: { username: 'inline_profile' } })).status()).toBe(200);
  await page.goto('/profile');
  const edit = page.getByRole('button', { name: '닉네임 수정', exact: true });
  const input = page.getByRole('textbox', { name: '닉네임', exact: true });
  const save = page.getByRole('button', { name: '닉네임 저장', exact: true });
  const cancel = page.getByRole('button', { name: '닉네임 수정 취소', exact: true });
  await edit.click(); await expect(input).toBeFocused();
  await input.fill('취소할 닉네임'); await input.press('Escape');
  await expect(page.getByRole('heading', { name: 'inline_profile', exact: true })).toBeVisible();
  await expect(edit).toBeFocused();
  await edit.click(); await input.fill('클릭 취소'); await cancel.click();
  expect((await (await api.get('/api/auth/session')).json()).user.username).toBe('inline_profile');

  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/profile/nickname', async (route) => { await pending; await route.continue(); });
  await edit.click(); await input.fill('새 프로필 이름'); await input.press('Enter');
  try {
    await expect(input).toHaveValue('새 프로필 이름');
    await expect(input).toBeDisabled(); await expect(save).toBeDisabled(); await expect(cancel).toBeDisabled();
    await expect(page.getByRole('status')).toHaveText('닉네임 저장 중…');
    expect((await (await api.get('/api/auth/session')).json()).user.username).toBe('inline_profile');
  } finally { release(); }
  await expect(page.getByRole('heading', { name: '새 프로필 이름', exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('닉네임을 변경했습니다.');
  await expect(page.getByRole('navigation', { name: '계정 및 화면 설정' }).getByRole('link', { name: '새 프로필 이름', exact: true })).toBeVisible();
  expect((await (await api.get('/api/auth/session')).json()).user).toMatchObject({ username: '새 프로필 이름', name: '새 프로필 이름' });
  await page.unroute('**/api/profile/nickname');

  await page.route('**/api/profile/nickname', (route) => route.fulfill({ status: 409, json: { error: '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.' } }));
  await edit.click(); await input.fill('사용 중인 이름'); await save.click();
  await expect(page.locator('.profile-nickname').getByRole('alert')).toContainText('이미 사용 중인 닉네임');
  await expect(input).toHaveValue('사용 중인 이름'); await expect(input).toBeEnabled();
  expect((await (await api.get('/api/auth/session')).json()).user.username).toBe('새 프로필 이름');
  await page.unroute('**/api/profile/nickname');
  await input.fill('abcdefghijklmnopqrstuvwx'); await input.press('Enter');
  await expect(page.getByRole('status')).toHaveText('닉네임을 변경했습니다.');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `output/playwright/profile-kgu-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  await edit.click(); await expect(input).toBeFocused();
  await expect(page.getByRole('form', { name: '닉네임 수정', exact: true }).getByText('abcdefghijklmnopqrstuvwx', { exact: true })).toBeHidden();
  const inputBounds = (await input.boundingBox())!;
  expect(inputBounds.x + inputBounds.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'output/playwright/profile-kgu-editing-mobile.png', fullPage: true, animations: 'disabled' });
  await input.press('Escape');
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.getByRole('button', { name: '화면 모드 전환' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme === 'dark' ? 'light' : 'dark');
  await page.screenshot({ path: 'output/playwright/profile-kgu-other-theme-mobile.png', fullPage: true, animations: 'disabled' });
});

test('administrator manages admission settings and decisions while anonymous and cross-origin writes fail', async ({ page, request }) => {
  expect((await request.patch('/api/admin/registration', { data: { action: 'settings' } })).status()).toBe(404);
  await admin(request);
  expect((await request.patch('/api/admin/registration', { data: { action: 'settings', enabled: true, startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-01T00:00:00Z', approval: 'NONE', programId: null } })).status()).toBe(400);
  await admin(page.context().request);
  await page.goto('/admin');
  await page.getByRole('button', { name: '가입 관리', exact: true }).click();
  await expect(page.getByRole('heading', { name: '가입 설정', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '가입 승인 방식', exact: true }).click();
  await page.getByRole('option', { name: '자동 — BARUN 참여승인 확인' }).click();
  await page.getByLabel('비교과 프로그램 ID').fill('15269');
  await page.getByRole('button', { name: '가입 설정 저장' }).click();
  await expect(page.getByRole('status')).toHaveText('저장했습니다.');
  expect((await (await request.get('/api/admin/registration')).json()).settings.approval).toBe('AUTO');
  const application = await db.registrationApplication.create({ data: { studentId: '202600009', realName: '테스트 신청자' } });
  await page.getByRole('button', { name: '새로고침', exact: true }).click();
  const row = page.getByRole('listitem').filter({ hasText: '202600009' });
  await row.getByRole('button', { name: '승인', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '승인', exact: true }).click();
  await expect(row.getByRole('button', { name: '승인 취소', exact: true })).toBeVisible();
  await row.getByRole('button', { name: '승인 취소', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '승인 취소', exact: true }).click();
  await expect.poll(async () => (await db.registrationApplication.findUniqueOrThrow({ where: { id: application.id } })).status).toBe('REVOKED');
  expect((await request.patch('/api/admin/registration', { headers: { Origin: 'https://attacker.invalid' }, data: { action: 'settings' } })).status()).toBe(403);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `output/playwright/registration-kgu-${width}.png`, fullPage: true, animations: 'disabled' });
  }
});

test('school login creates a verified-name profile, handles duplicate names and keeps credentials private', async ({ page, playwright }) => {
  await page.goto('/register');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('학번', { exact: true }).fill('202600001');
  await page.getByLabel('비밀번호', { exact: true }).fill('school-password-fixture');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/challenges$/);
  const api = page.context().request;
  const user = await db.user.findUniqueOrThrow({ where: { studentId: '202600001' } });
  expect(user.username).toBe('홍길동'); expect(user.passwordHash).toBeNull(); expect(user.email).toBeNull();
  const session = await (await api.get('/api/auth/session')).json();
  expect(JSON.stringify(session)).not.toMatch(/school-password-fixture|DO-NOT-PERSIST|studentId|realName/);
  const persisted = { user, tickets: await db.schoolLoginTicket.findMany(), logs: await db.$queryRaw`SELECT * FROM audit_logs` };
  expect(JSON.stringify(persisted)).not.toMatch(/school-password-fixture|DO-NOT-PERSIST/);
  for (const path of ['/api/register', '/api/kgu/complete']) expect((await api.post(path, { data: {} })).status()).toBe(404);
  const second = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${address++}` } });
  try {
    await schoolSignIn(second, '202600002');
    expect((await (await second.get('/api/auth/session')).json()).user.username).toBe('홍길동_0002');
  } finally { await second.dispose(); }
  expect((await api.post('/api/challenges/e2e-markdown/submit', { data: { flag: 'KCTF{e2e_signal}' } })).status()).toBe(200);
  await page.goto('/profile');
  await page.getByRole('button', { name: '닉네임 수정', exact: true }).click();
  await page.getByRole('textbox', { name: '닉네임', exact: true }).fill('한글 닉네임');
  await page.getByRole('button', { name: '닉네임 저장' }).click();
  await expect(page.getByRole('heading', { name: '한글 닉네임', exact: true })).toBeVisible();
  await page.goto('/scoreboard');
  await expect(page.getByRole('region', { name: '참가자 순위' }).getByRole('link', { name: '한글 닉네임', exact: true })).toBeVisible();
});

test('configured school administrators bypass admission policy but still need their school password', async ({ request }) => {
  await admin(request);
  await settings(request, { enabled: false, approval: 'AUTO', programId: 15269, endsAt: '2020-01-01T00:00:00Z' });
  expect((await request.post('/api/kgu/login', { data: school('202600099', 'wrong-password') })).status()).toBe(401);
  await schoolSignIn(request, '202600099');
  expect((await (await request.get('/api/auth/session')).json()).user).toMatchObject({ role: 'ADMIN', registrationStatus: 'APPROVED' });
  const calls: { path: string }[] = await (await fetch('http://127.0.0.1:7101/test/requests')).json();
  expect(calls).toHaveLength(2); expect(calls.every((call) => call.path === '/v1/students/info')).toBe(true);
  const user = await db.user.findUniqueOrThrow({ where: { studentId: '202600099' } });
  expect(user.passwordHash).toBeNull(); expect(user.email).toBeNull();
  const application = await db.registrationApplication.findUniqueOrThrow({ where: { studentId: '202600099' } });
  expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'REVOKED' } })).status()).toBe(400);
  expect((await request.post('/api/kgu/login', { data: school() })).status()).toBe(403);
  expect((await signIn(request, { email: 'e2e-admin@example.test', password: 'e2e-password-123' })).url).toContain('CredentialsSignin');
});

test('automatic admission requires exact BARUN approval and shows guidance for unapproved applications', async ({ request, playwright, page }) => {
  await admin(request); await settings(request, { approval: 'AUTO', programId: 15269 });
  const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${address++}` } });
  try {
    await schoolSignIn(student);
    for (const studentId of ['202600003', '202600005']) {
      const login = await (await student.post('/api/kgu/login', { data: school(studentId) })).json();
      expect(login).toEqual({ next: 'barun_required', programId: 15269 });
      const application = await db.registrationApplication.findUniqueOrThrow({ where: { studentId } });
      expect(application.status).toBe('PENDING'); expect(application.userId).not.toBeNull();
    }
    const calls: { path: string }[] = await (await fetch('http://127.0.0.1:7101/test/requests')).json();
    expect(calls.filter((call) => call.path === '/v1/students/barun/programs/15269/application')).toHaveLength(3);
    await page.goto('/login');
    await page.getByLabel('학번', { exact: true }).fill('202600005');
    await page.getByLabel('비밀번호', { exact: true }).fill('school-password-fixture');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('참여 신청이 확인되지 않았습니다.');
    await expect(page.getByRole('link', { name: '비교과 프로그램 신청 바로가기' })).toHaveAttribute('href', 'https://barun.kyonggi.ac.kr/ko/job/program/program/list/view/15269');
    expect(await (await page.context().request.get('/api/auth/session')).json()).toBeNull();
  } finally { await student.dispose(); }
});

test('manual approval, rejection, closure and revocation enforce access for live sessions', async ({ request, playwright }) => {
  await admin(request); await settings(request, { approval: 'MANUAL' });
  const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${address++}` } });
  try {
    expect(await (await student.post('/api/kgu/login', { data: school() })).json()).toEqual({ next: 'pending' });
    expect(await (await student.get('/api/auth/session')).json()).toBeNull();
    const application = await db.registrationApplication.findUniqueOrThrow({ where: { studentId: '202600001' } });
    for (const status of ['REJECTED', 'APPROVED'] as const) {
      expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status } })).status()).toBe(200);
      if (status === 'REJECTED') expect((await student.post('/api/kgu/login', { data: school() })).status()).toBe(403);
    }
    await settings(request, { enabled: false, endsAt: '2020-01-01T00:00:00Z' });
    await schoolSignIn(student);
    expect((await (await student.get('/api/auth/session')).json()).user.registrationStatus).toBe('APPROVED');
    expect((await student.post('/api/kgu/login', { data: school('202600002') })).status()).toBe(403);
    expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'REVOKED' } })).status()).toBe(200);
    for (const path of ['/api/instances', '/api/challenges/e2e-markdown/file']) expect((await student.get(path)).status()).toBe(403);
    expect((await student.post('/api/challenges/e2e-markdown/submit', { data: { flag: 'KCTF{e2e_signal}' } })).status()).toBe(403);
    expect((await student.post('/api/kgu/login', { data: school() })).status()).toBe(403);
  } finally { await student.dispose(); }
});

test('login tickets cannot be replayed, used after expiry or used after admission is revoked', async ({ request, playwright }) => {
  await admin(request);
  const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${address++}` } });
  try {
    const first = await (await student.post('/api/kgu/login', { data: school() })).json();
    await signIn(student, { ticket: first.ticket });
    expect((await signIn(student, { ticket: first.ticket })).url).toContain('CredentialsSignin');
    const expired = await (await student.post('/api/kgu/login', { data: school() })).json();
    await db.schoolLoginTicket.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await signIn(student, { ticket: expired.ticket })).url).toContain('CredentialsSignin');
    const revoked = await (await student.post('/api/kgu/login', { data: school() })).json();
    const application = await db.registrationApplication.findUniqueOrThrow({ where: { studentId: '202600001' } });
    expect((await request.patch('/api/admin/registration', { data: { action: 'decision', id: application.id, status: 'REVOKED' } })).status()).toBe(200);
    expect((await signIn(student, { ticket: revoked.ticket })).url).toContain('CredentialsSignin');
  } finally { await student.dispose(); }
});

test('policy changes during BARUN requests cannot grant stale approval and upstream errors stay safe', async ({ request, playwright }) => {
  await admin(request); await settings(request, { approval: 'AUTO', programId: 15269 });
  const student = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3101', extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${address++}` } });
  try {
    const attempt = student.post('/api/kgu/login', { data: school('202600006') });
    await expect.poll(async () => (await (await fetch('http://127.0.0.1:7101/test/requests')).json()).some((item: { path: string }) => item.path.includes('/barun/'))).toBe(true);
    await settings(request, { approval: 'MANUAL' });
    expect((await attempt).status()).toBe(409);
    expect(await db.registrationApplication.count({ where: { studentId: '202600006' } })).toBe(0);
    const failure = await student.post('/api/kgu/login', { data: school('202600004') });
    expect(failure.status()).toBe(503); expect(await failure.text()).not.toContain('upstream-private-detail');
  } finally { await student.dispose(); }
});
