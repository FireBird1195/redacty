import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.ts';

/**
 * The phone journey in each phone browser's engine: Safari (WebKit), Chrome
 * (also Samsung Internet and Edge) and Firefox. `npm run test:phones` needs
 * all three installed: `npx playwright install chromium webkit firefox`. Add
 * `-- --project=android` to run with Chromium alone.
 */
export default defineConfig({
  ...base,
  testDir: 'tests/phones',
  timeout: 90_000,
  // One at a time: side by side they slow each other down, and one test times taps.
  workers: 1,
  // CHROME_PATH (see the main settings) is for Chromium only.
  use: { ...base.use, launchOptions: {} },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'iphone-small', use: { ...devices['iPhone SE'] } },
    { name: 'ipad', use: { ...devices['iPad (gen 7)'] } },
    { name: 'android', use: { ...devices['Pixel 7'], launchOptions: base.use?.launchOptions } },
    // Playwright can't make Firefox a full phone, so this is its engine at a phone's size, with touch.
    { name: 'firefox', use: { browserName: 'firefox', viewport: { width: 360, height: 740 }, hasTouch: true } },
  ],
});
