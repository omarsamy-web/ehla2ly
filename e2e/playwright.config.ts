import { defineConfig, devices } from '@playwright/test';

// Needs: Postgres, the backend on :3000 with ADMIN_PHONES=01022222222, and the web app on :5173 (npm run dev) or :4173 (preview).
// Locally with the sandbox's preinstalled browser: PW_CHROMIUM_PATH=/opt/pw-browsers/chromium
const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './global-setup.ts',
  use: {
    baseURL: base,
    locale: 'en-GB',
    trace: 'off',
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {} } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
});
