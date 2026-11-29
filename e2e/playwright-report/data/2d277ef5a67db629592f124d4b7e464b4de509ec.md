# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: booking.spec.ts >> a new client signs up, books a free slot and sees it in My bookings
- Location: tests/booking.spec.ts:15:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('E2E Barber Shop')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('E2E Barber Shop') with timeout 5000ms
  - waiting for getByText('E2E Barber Shop')

```

```yaml
- link "Skip to content":
  - /url: "#main"
- banner:
  - link "Ehlaqly":
    - /url: /
  - navigation "main":
    - link "Barber shops":
      - /url: /
    - link "My bookings":
      - /url: /bookings
  - button "language": ع
  - link "E2E Client":
    - /url: /account
  - button "Sign out"
- main:
  - heading "My bookings" [level=1]
  - heading "Upcoming" [level=2]
  - heading "صالون الاختبار" [level=3]
  - paragraph: with E2E Hassan
  - text: Booked Wed 2 Dec, 10:30 – 11:00
  - strong: 150 EGP
  - button "Cancel"
- contentinfo: Ehlaqly · Barber booking in Egypt
```

# Test source

```ts
  1  | import AxeBuilder from '@axe-core/playwright';
  2  | import { expect, test } from '@playwright/test';
  3  | 
  4  | test.beforeEach(async ({ page }) => {
  5  |   await page.addInitScript(() => localStorage.setItem('7la2.lang', 'en')); // stable English text
  6  | });
  7  | 
  8  | test('home lists the shop and the shop page opens', async ({ page }) => {
  9  |   await page.goto('/');
  10 |   await page.getByRole('link', { name: /E2E Barber Shop/ }).click();
  11 |   await expect(page.getByRole('heading', { name: 'E2E Barber Shop' })).toBeVisible();
  12 |   await expect(page.getByText('Haircut')).toBeVisible();
  13 | });
  14 | 
  15 | test('a new client signs up, books a free slot and sees it in My bookings', async ({ page }) => {
  16 |   const phone = '0105' + String(Date.now()).slice(-7);
  17 |   await page.goto('/register');
  18 |   await page.locator('#name').fill('E2E Client');
  19 |   await page.locator('#phone').fill(phone);
  20 |   await page.locator('#password').fill('E2e-password-1');
  21 |   await page.locator('#confirm').fill('E2e-password-1');
  22 |   await page.getByRole('button', { name: /create account/i }).click();
  23 |   await expect(page).toHaveURL(/\/$/);
  24 | 
  25 |   await page.getByRole('link', { name: /E2E Barber Shop/ }).click();
  26 |   await page.getByText('Haircut').click();
  27 |   await page.getByText('E2E Hassan').click();
  28 |   const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  29 |   await page.locator('#date').fill(date);
  30 |   const slot = page.getByRole('radio').filter({ hasText: /\d/ }).first();
  31 |   await slot.click();
  32 |   await page.getByRole('button', { name: /confirm booking/i }).click();
  33 |   await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
  34 | 
  35 |   await page.goto('/bookings');
> 36 |   await expect(page.getByText('E2E Barber Shop')).toBeVisible();
     |                                                   ^ Error: expect(locator).toBeVisible() failed
  37 | });
  38 | 
  39 | test('signing in with a wrong password shows an error and does not sign in', async ({ page }) => {
  40 |   await page.goto('/login');
  41 |   await page.locator('#phone').fill('01011100001');
  42 |   await page.locator('#password').fill('wrong-password-x');
  43 |   await page.getByRole('button', { name: /^sign in$/i }).click();
  44 |   await expect(page.getByRole('alert')).toBeVisible();
  45 |   await expect(page).toHaveURL(/\/login/);
  46 | });
  47 | 
  48 | for (const path of ['/', '/login', '/register']) {
  49 |   test(`no accessibility violations (WCAG 2 A/AA) on ${path}`, async ({ page }) => {
  50 |     await page.goto(path);
  51 |     await page.waitForLoadState('networkidle');
  52 |     const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  53 |     expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`)).toEqual([]);
  54 |   });
  55 | }
  56 | 
```