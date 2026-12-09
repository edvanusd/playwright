import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.continue();
    return route.abort('blockedbyclient');
  });
  await page.goto('./', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: 'Masuk ke akun Anda' })).toBeVisible();
});

test('LIVE: halaman login, label, dan logo tersedia', async ({ page }) => {
  await expect(page).toHaveTitle('Universe CRM');
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeEnabled();
  const logo = page.getByRole('img', { name: 'Universe Solusi Digital' });
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test('LIVE: password disamarkan dan autocomplete sesuai', async ({ page }) => {
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.getByLabel('Username', { exact: true })).toHaveAttribute('autocomplete', 'username');
});

for (const scenario of [
  { name: 'kedua field kosong', username: '', password: '' },
  { name: 'password kosong', username: 'qa_synthetic_user', password: '' },
  { name: 'username kosong', username: '', password: 'synthetic-not-a-secret' },
  { name: 'username hanya spasi', username: '   ', password: 'synthetic-not-a-secret' },
]) {
  test(`LIVE: validasi ${scenario.name}`, async ({ page }) => {
    const writes: string[] = [];
    page.on('request', req => { if (req.method() === 'POST') writes.push(req.url()); });
    await page.getByLabel('Username', { exact: true }).fill(scenario.username);
    await page.getByLabel('Password', { exact: true }).fill(scenario.password);
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Isi username dan password.');
    await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeEnabled();
    expect(writes).toEqual([]);
  });
}

test('LIVE: navigasi keyboard dan submit dengan Enter', async ({ page }) => {
  const username = page.getByLabel('Username', { exact: true });
  const password = page.getByLabel('Password', { exact: true });
  await username.focus();
  await page.keyboard.press('Tab');
  await expect(password).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Isi username dan password.');
});

test('LIVE: reload tetap meminta autentikasi', async ({ page }) => {
  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: 'Masuk ke akun Anda' })).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
});

test('LIVE: tidak ada horizontal overflow dan tombol dapat dijangkau', async ({ page }) => {
  const sizes = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.viewport + 1);
  await page.getByRole('button', { name: 'Masuk', exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeInViewport();
});

test('LIVE: boot halaman tanpa exception JavaScript', async ({ page }, testInfo) => {
  const errors: string[] = [];
  const warnings: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
    if (msg.type() === 'warning') warnings.push(msg.text());
  });
  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: 'Masuk ke akun Anda' })).toBeVisible();
  await testInfo.attach('console-boot', {
    body: JSON.stringify({ errors, warnings }, null, 2), contentType: 'application/json',
  });
  expect(errors).toEqual([]);
});

test('MOCK: username tidak ditemukan dan input dinormalisasi', async ({ page }) => {
  await page.route('**/rest/v1/rpc/login_lookup', route => route.fulfill({ json: [] }));
  await page.getByLabel('Username', { exact: true }).fill('  QA_SYNTHETIC_USER  ');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-not-a-secret');
  const lookup = page.waitForRequest(req => req.url().includes('/rest/v1/rpc/login_lookup'));
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  expect((await lookup).postDataJSON()).toEqual({ p_username: 'qa_synthetic_user' });
  await expect(page.getByRole('alert')).toHaveText('Username atau password salah.');
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeEnabled();
  await expect(page.locator('#app')).toBeHidden();
});

test('MOCK: karyawan tidak aktif ditolak', async ({ page }) => {
  await page.route('**/rest/v1/rpc/login_lookup', route => route.fulfill({
    json: [{ email: 'qa-synthetic@example.invalid', active: false }],
  }));
  await page.getByLabel('Username', { exact: true }).fill('qa_synthetic_user');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-not-a-secret');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Akun ini tidak terdaftar sebagai karyawan aktif di Universe.');
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeEnabled();
  await expect(page.locator('#app')).toBeHidden();
});

test('MOCK: kredensial salah ditangani oleh UI', async ({ page }) => {
  await page.route('**/rest/v1/rpc/login_lookup', route => route.fulfill({
    json: [{ email: 'qa-synthetic@example.invalid', active: true }],
  }));
  await page.route('**/auth/v1/token?grant_type=password', route => route.fulfill({
    status: 400, json: { code: 'invalid_credentials', message: 'Invalid login credentials' },
  }));
  await page.getByLabel('Username', { exact: true }).fill('qa_synthetic_user');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-not-a-secret');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Username atau password salah.');
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeEnabled();
  await expect(page.locator('#app')).toBeHidden();
});

test('MOCK: tombol dinonaktifkan selama request lalu aktif kembali', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/rest/v1/rpc/login_lookup', async route => {
    await gate;
    await route.fulfill({ json: [] });
  });
  await page.getByLabel('Username', { exact: true }).fill('qa_synthetic_user');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-not-a-secret');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  try {
    await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toHaveText('Username atau password salah.');
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeEnabled();
});
