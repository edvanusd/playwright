import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: process.env.DASH_SUITE === 'auth' ? 'authenticated.spec.ts' : 'login.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: process.env.DASH_SUITE === 'auth' ? 180_000 : 45_000,
  expect: { timeout: 30_000 },
  outputDir: process.env.DASH_OUTPUT_DIR || '../.runtime/test-results',
  reporter: [['./reporter.cjs']],
  use: {
    baseURL: 'https://edvanusd.github.io/universe-crm/',
    trace: 'off', screenshot: 'off', video: 'off',
    reducedMotion: 'reduce', navigationTimeout: 45_000,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {},
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
  ],
});
