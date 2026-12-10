// Takes design screenshots at 1440, 1280, 768 and 390 px wide.
// Run `npm run build && npx vite preview --port 4173` first, then:
//   node scripts/screenshots.mjs [output-folder]
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
const OUT = process.argv[2] ?? 'docs/screenshots/all';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
const sizes = (process.env.SIZES ?? '1440x900,1280x800,768x1024,390x844').split(',').map((s) => s.split('x').map(Number));
const scale = Number(process.env.SCALE ?? 1);
for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, hasTouch: w < 800, isMobile: w < 500 });
  const page = await ctx.newPage();
  await page.goto('http://localhost:4173/');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${w}-1-home.png` });
  await page.getByRole('button', { name: 'sample payslip' }).click();
  await page.getByTestId('findings-summary').waitFor({ state: 'attached', timeout: 20000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${w}-2-workspace.png` });
  if (w < 768) {
    await page.getByRole('button', { name: /^Review \(/ }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${w}-3-review-sheet.png` });
    await page.getByRole('button', { name: /^Redact all \d+/ }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
  } else {
    if (w < 1024) {
      await page.getByRole('button', { name: /^Review \(/ }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${w}-3-review-open.png` });
    }
    await page.getByRole('button', { name: /^Redact all \d+/ }).click();
  }
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${w}-4-marked.png` });
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${w}-5-export.png` });
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await page.getByRole('heading', { name: 'Your document is ready to share.' }).waitFor({ timeout: 60000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${w}-6-ready.png` });
  await ctx.close();
}
await browser.close();
