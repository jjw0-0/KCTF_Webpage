import { expect, test } from '@playwright/test';

test('login page uses KGU studentId input and /register redirects to /login', async ({ page }) => {
  await page.goto('/register');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('학번')).toBeVisible();
  await expect(page.getByLabel('비밀번호')).toBeVisible();
});

test('wrong admin password and nonexistent ID return identical 401 error', async ({ request }) => {
  const wrongPw = await request.post('/api/kgu/login', {
    data: { loginId: 'e2e_admin', password: 'wrong-password' },
  });
  const missingId = await request.post('/api/kgu/login', {
    data: { loginId: 'nonexistent_user', password: 'wrong-password' },
  });
  expect(wrongPw.status()).toBe(401);
  expect(missingId.status()).toBe(401);
  expect(await wrongPw.json()).toEqual(await missingId.json());
});

test('admin account signs in via /login and accesses /admin and /archive', async ({ page }) => {
  await page.goto('/login?callbackUrl=%2Fadmin');
  await page.getByLabel('학번').fill('e2e_admin');
  await page.getByLabel('비밀번호').fill('e2e-password-123');
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto('/archive');
  await expect(page.getByRole('heading', { name: /Archive/ })).toBeVisible();
});
