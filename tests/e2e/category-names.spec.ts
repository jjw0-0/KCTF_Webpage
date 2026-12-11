import { expect, test } from '@playwright/test';

test('category creation and renaming use the full name throughout the participant screens', async ({ page }, testInfo) => {
  await page.goto('/login?callbackUrl=%2Fadmin');
  await page.getByLabel('학번', { exact: true }).fill('e2e_admin');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole('button', { name: '카테고리 관리', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: '약칭', exact: true })).toHaveCount(0);
  await expect(page.locator('input[name="newCategoryShortName"]')).toHaveCount(0);
  await expect(page.locator('input[name="newCategorySlug"]')).toHaveCount(0);

  const name = 'Application Security Research';
  const renamed = 'Web Application Security Research';
  let categoryId: string | undefined;
  try {
    await page.getByLabel('새 카테고리명', { exact: true }).fill(name);
    const created = page.waitForResponse((response) => response.url().endsWith('/api/categories') && response.request().method() === 'POST');
    await page.getByRole('button', { name: '추가', exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const payload = await response.json();
    const category = payload.categories.find((entry: { name: string }) => entry.name === name);
    expect(category).toBeDefined();
    categoryId = category.id;
    expect(category.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(category).not.toHaveProperty('shortName');
    expect(category).not.toHaveProperty('slug');
    expect(category).not.toHaveProperty('legacySlug');
    const address = `/challenges?category=${category.id}`;
    await expect(page.getByRole('link', { name: `${name} 카테고리 주소`, exact: true })).toHaveAttribute('href', address);

    await page.getByRole('textbox', { name: `${name} 이름`, exact: true }).fill(renamed);
    const saved = page.waitForResponse((result) => result.url().endsWith('/api/categories') && result.request().method() === 'PUT');
    await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByRole('textbox', { name: `${renamed} 이름`, exact: true })).toBeEnabled();
    await expect(page.getByRole('link', { name: `${renamed} 카테고리 주소`, exact: true })).toHaveAttribute('href', address);
    await page.screenshot({ path: testInfo.outputPath('category-admin.png'), fullPage: true });

    await page.goto('/');
    const categoryLabel = page.locator('.landing-categories span').filter({ hasText: renamed });
    await expect(categoryLabel).toHaveText(renamed);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(categoryLabel).toBeVisible();
      expect(await categoryLabel.evaluate((element) => getComputedStyle(element).whiteSpace)).toBe('nowrap');
    }
    await page.screenshot({ path: testInfo.outputPath('category-home-mobile.png'), fullPage: true });

    await page.goto(address);
    await expect(page.getByRole('group', { name: '카테고리 필터' }).getByRole('button', { name: renamed, exact: true })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    if (categoryId) {
      const removed = await page.request.delete(`/api/categories/${categoryId}`);
      expect(removed.ok()).toBe(true);
    }
  }
});

test('identically named categories have independent UUID filters and old addresses redirect to UUIDs', async ({ page }) => {
  await page.goto('/login?callbackUrl=%2Fchallenges');
  await page.getByLabel('학번', { exact: true }).fill('e2e_admin');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/challenges$/);

  const ids: string[] = [];
  try {
    for (let index = 0; index < 2; index++) {
      const response = await page.request.post('/api/categories', { data: { name: 'Duplicate Filter' } });
      expect(response.status()).toBe(201);
      const { categories } = await response.json();
      const created = categories.find((category: { id: string; name: string }) => category.name === 'Duplicate Filter' && !ids.includes(category.id));
      ids.push(created.id);
    }
    expect(ids[0]).not.toBe(ids[1]);
    await page.goto('/challenges');
    const filters = page.getByRole('group', { name: '카테고리 필터' }).getByRole('button', { name: 'Duplicate Filter', exact: true });
    await expect(filters).toHaveCount(2);
    for (const [index, id] of ids.entries()) {
      await filters.nth(index).click();
      await expect(page).toHaveURL(new RegExp(`category=${id}`));
      await expect(filters.nth(index)).toHaveAttribute('aria-pressed', 'true');
      await expect(filters.nth(1 - index)).toHaveAttribute('aria-pressed', 'false');
    }
    await page.reload();
    await expect(filters.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'ALL', exact: true }).click();
    await expect(page).toHaveURL(/\/challenges$/);

    const categories = (await (await page.request.get('/api/categories')).json()).categories;
    const web = categories.find((category: { name: string }) => category.name === 'Web');
    await page.goto('/challenges?category=web&challenge=e2e-markdown');
    await expect(page).toHaveURL(new RegExp(`category=${web.id}&challenge=e2e-markdown`));
    await expect(page.getByRole('group', { name: '카테고리 필터' }).getByRole('button', { name: 'Web', exact: true })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    for (const id of ids) expect((await page.request.delete(`/api/categories/${id}`)).ok()).toBe(true);
  }
});

test('restoring default categories keeps existing UUIDs and challenge links stable', async ({ page }) => {
  await page.goto('/login?callbackUrl=%2Fadmin');
  await page.getByLabel('학번', { exact: true }).fill('e2e_admin');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const before = (await (await page.request.get('/api/categories')).json()).categories;
  const webId = before.find((category: { name: string }) => category.name === 'Web').id;
  let restoredIds: string[] | undefined;
  for (let run = 0; run < 2; run++) {
    const response = await page.request.post('/api/categories/reset');
    expect(response.status()).toBe(200);
    const { categories } = await response.json();
    expect(categories).toHaveLength(7);
    expect(categories.find((category: { name: string }) => category.name === 'Web').id).toBe(webId);
    const ids = categories.map((category: { id: string }) => category.id).sort();
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    if (restoredIds) expect(ids).toEqual(restoredIds);
    restoredIds = ids;
  }
  await page.goto(`/challenges?category=${webId}`);
  await expect(page.getByRole('heading', { name: 'Web', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Markdown Signal,/ })).toBeVisible();
});

test('an explicit internal value controls the address while blank edit fields preserve it', async ({ page }, testInfo) => {
  await page.goto('/login?callbackUrl=%2Fadmin');
  await page.getByLabel('학번', { exact: true }).fill('e2e_admin');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole('button', { name: '카테고리 관리', exact: true }).click();
  let id: string | undefined;
  try {
    await page.getByLabel('새 카테고리명', { exact: true }).fill('Address Override');
    await page.getByLabel('새 카테고리 내부 값', { exact: true }).fill('explicit-value');
    const created = page.waitForResponse((response) => response.url().endsWith('/api/categories') && response.request().method() === 'POST');
    await page.getByRole('button', { name: '추가', exact: true }).click();
    expect((await created).status()).toBe(201);
    const { categories } = await (await created).json();
    id = categories.find((category: { name: string }) => category.name === 'Address Override').id;
    await expect(page.getByRole('link', { name: 'Address Override 카테고리 주소', exact: true })).toHaveAttribute('href', '/challenges?category=explicit-value');
    const input = page.getByRole('textbox', { name: 'Address Override 내부 값', exact: true });
    await expect(input).toHaveValue('');
    await input.fill('changed-route');
    const changed = page.waitForResponse((response) => response.url().endsWith('/api/categories') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
    expect((await changed).status()).toBe(200);
    await expect(input).toHaveValue('');
    await expect(page.getByRole('link', { name: 'Address Override 카테고리 주소', exact: true })).toHaveAttribute('href', '/challenges?category=changed-route');

    await page.getByRole('textbox', { name: 'Address Override 이름', exact: true }).fill('Renamed Override');
    await page.getByRole('textbox', { name: 'Renamed Override 내부 값', exact: true }).fill('   ');
    const saved = page.waitForResponse((response) => response.url().endsWith('/api/categories') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
    expect((await saved).status()).toBe(200);
    await page.reload();
    await page.getByRole('button', { name: '카테고리 관리', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Renamed Override 내부 값', exact: true })).toHaveValue('');
    await expect(page.getByRole('link', { name: 'Renamed Override 카테고리 주소', exact: true })).toHaveAttribute('href', '/challenges?category=changed-route');
    await page.screenshot({ path: testInfo.outputPath('internal-value-admin.png'), fullPage: true });

    await page.goto(`/challenges?category=${id}`);
    await expect(page).toHaveURL(/\/challenges\?category=changed-route$/);
    await expect(page.getByRole('button', { name: 'Renamed Override', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'ALL', exact: true }).click();
    await page.getByRole('button', { name: 'Renamed Override', exact: true }).click();
    await expect(page).toHaveURL(/\/challenges\?category=changed-route$/);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Renamed Override', exact: true })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    if (id) expect((await page.request.delete(`/api/categories/${id}`)).ok()).toBe(true);
  }
});

test('the category API validates internal values and rejects duplicate assignments atomically', async ({ page }) => {
  await page.goto('/login?callbackUrl=%2Fadmin');
  await page.getByLabel('학번', { exact: true }).fill('e2e_admin');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  type CategoryResponse = { id: string; name: string; internalValue?: string };
  const ids: string[] = [];
  const list = async (): Promise<CategoryResponse[]> => (await (await page.request.get('/api/categories')).json()).categories;
  const create = async (name: string, internalValue?: string) => {
    const response = await page.request.post('/api/categories', { data: { name, internalValue } });
    expect(response.status()).toBe(201);
    const category = (await response.json()).categories.find((entry: CategoryResponse) => entry.name === name);
    ids.push(category.id);
    return category as CategoryResponse;
  };
  try {
    const first = await create('Internal API First');
    const second = await create('Internal API Second', '   ');
    expect(second.internalValue).toBeUndefined();
    const update = async (value: unknown) => page.request.put('/api/categories', {
      data: { categories: (await list()).map((category) => ({ ...category, internalValue: category.id === first.id ? value : undefined })) },
    });
    for (const value of ['../admin', 'a/b', '%2fadmin', 'a?b', 'a#b', '<script>', 'a b', 'UPPER', '-leading', 'trailing-', 'all', 'f3354d2c-901e-4253-b59e-5121d543a001', 'a'.repeat(65), 123, null, {}, []]) {
      expect((await page.request.post('/api/categories', { data: { name: 'Invalid Value', internalValue: value } })).status()).toBe(400);
      expect((await update(value)).status()).toBe(400);
    }
    expect((await update('web')).status()).toBe(409);
    expect((await update('a'.repeat(64))).status()).toBe(200);
    expect((await update('   ')).status()).toBe(200);
    expect((await list()).find((category) => category.id === first.id)?.internalValue).toBe('a'.repeat(64));
    expect((await update('valid-value_1')).status()).toBe(200);
    expect((await page.request.post('/api/categories', { data: { name: 'Duplicate Value', internalValue: 'valid-value_1' } })).status()).toBe(409);

    const before = await list();
    const duplicateBatch = before.map((category) => ({ ...category, internalValue: ids.includes(category.id) ? 'batch-duplicate' : undefined }));
    expect((await page.request.put('/api/categories', { data: { categories: duplicateBatch } })).status()).toBe(409);
    expect(await list()).toEqual(before);
    const invalidIds = before.map((category) => ({ ...category, id: category.id === first.id ? '../invalid-id' : category.id, internalValue: undefined }));
    expect((await page.request.put('/api/categories', { data: { categories: invalidIds } })).status()).toBe(400);

    const concurrent = await Promise.all(['Concurrent One', 'Concurrent Two'].map((name) => page.request.post('/api/categories', { data: { name, internalValue: 'concurrent-value' } })));
    expect(concurrent.map((response) => response.status()).sort()).toEqual([201, 409]);
    for (const response of concurrent) {
      if (response.status() === 201) ids.push((await response.json()).categories.find((category: CategoryResponse) => category.internalValue === 'concurrent-value').id);
    }
  } finally {
    for (const id of ids) expect((await page.request.delete(`/api/categories/${id}`)).ok()).toBe(true);
  }
});
