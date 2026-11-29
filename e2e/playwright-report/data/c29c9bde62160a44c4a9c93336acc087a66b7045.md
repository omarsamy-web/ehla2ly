# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: booking.spec.ts >> no accessibility violations (WCAG 2 A/AA) on /register
- Location: tests/booking.spec.ts:49:7

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "link-in-text-block: .center > a[href$=\"login\"][data-discover=\"true\"]",
+ ]
```

# Page snapshot

```yaml
- generic [ref=e2]:
  - link "Skip to content" [ref=e3] [cursor=pointer]:
    - /url: "#main"
  - banner [ref=e4]:
    - generic [ref=e5]:
      - link "Ehlaqly" [ref=e6] [cursor=pointer]:
        - /url: /
      - navigation "main" [ref=e13]:
        - link "Barber shops" [ref=e14] [cursor=pointer]:
          - /url: /
      - generic [ref=e16]:
        - button "language" [ref=e17] [cursor=pointer]: ع
        - link "Sign in" [ref=e18] [cursor=pointer]:
          - /url: /login
        - link "Create account" [ref=e19] [cursor=pointer]:
          - /url: /register
  - main [ref=e20]:
    - generic [ref=e21]:
      - complementary [aria-hidden] [ref=e22]:
        - paragraph [ref=e29]: Ehlaqly
      - generic [ref=e30]:
        - tablist [ref=e31]:
          - tab "Sign in" [ref=e32] [cursor=pointer]
          - tab "Create account" [selected] [ref=e33] [cursor=pointer]
        - generic [ref=e34]:
          - heading "Create your account" [level=1] [ref=e35]
          - paragraph [ref=e36]: It takes less than a minute. No codes, no waiting.
        - generic [ref=e37]:
          - generic [ref=e38]:
            - generic [ref=e39]: Your name
            - textbox "Your name" [active] [ref=e40]
          - generic [ref=e41]:
            - generic [ref=e42]: Mobile number
            - textbox "Mobile number For example 01012345678" [ref=e43]:
              - /placeholder: "01012345678"
            - generic [ref=e44]: For example 01012345678
          - generic [ref=e45]:
            - generic [ref=e46]: Password
            - generic [ref=e47]:
              - textbox "Password Show At least 8 characters." [ref=e48]
              - button "Show" [ref=e49] [cursor=pointer]
            - generic [ref=e50]: At least 8 characters.
          - generic [ref=e51]:
            - generic [ref=e52]: Confirm password
            - generic [ref=e53]:
              - textbox "Confirm password Show" [ref=e54]
              - button "Show" [ref=e55] [cursor=pointer]
          - group [ref=e56]:
            - generic "Friend’s referral code" [ref=e57] [cursor=pointer]
          - button "Create account" [disabled] [ref=e58]
        - paragraph [ref=e59]:
          - text: Already have an account?
          - link "Sign in" [ref=e60] [cursor=pointer]:
            - /url: /login
  - contentinfo [ref=e61]: Ehlaqly · Barber booking in Egypt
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
  36 |   await expect(page.getByText('E2E Barber Shop')).toBeVisible();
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
> 53 |     expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`)).toEqual([]);
     |                                                                                ^ Error: expect(received).toEqual(expected) // deep equality
  54 |   });
  55 | }
  56 | 
```