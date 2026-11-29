import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('7la2.lang', 'en')); // stable English text
});

test('home lists the shop and the shop page opens', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /E2E Barber Shop/ }).click();
  await expect(page.getByRole('heading', { name: 'E2E Barber Shop' })).toBeVisible();
  await expect(page.getByText('Haircut')).toBeVisible();
});

test('a new client signs up, books a free slot and sees it in My bookings', async ({ page }) => {
  const phone = '0105' + String(Date.now()).slice(-7);
  await page.goto('/register');
  await page.locator('#name').fill('E2E Client');
  await page.locator('#phone').fill(phone);
  await page.locator('#password').fill('E2e-password-1');
  await page.locator('#confirm').fill('E2e-password-1');
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole('link', { name: /E2E Barber Shop/ }).click();
  await page.getByText('Haircut').click();
  await page.getByText('E2E Hassan').click();
  const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await page.locator('#date').fill(date);
  const slot = page.getByRole('radio').filter({ hasText: /\d/ }).first();
  await slot.click();
  await page.getByRole('button', { name: /confirm booking/i }).click();
  await expect(page.getByText('Your booking is confirmed.')).toBeVisible();

  await page.goto('/bookings');
  await expect(page.getByText('E2E Barber Shop')).toBeVisible();
});

test('signing in with a wrong password shows an error and does not sign in', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#phone').fill('01011100001');
  await page.locator('#password').fill('wrong-password-x');
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

for (const path of ['/', '/login', '/register']) {
  test(`no accessibility violations (WCAG 2 A/AA) on ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`)).toEqual([]);
  });
}
