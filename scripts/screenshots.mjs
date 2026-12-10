// Takes design screenshots at 1440, 1280, 768 and 390 px wide.
// Run `npm run build && npx vite preview --port 4173` first, then:
//   node scripts/screenshots.mjs [output-folder]
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
const OUT = process.argv[2] ?? 'docs/screenshots/all';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
const sizes = [[1440, 900], [1280, 800], [768, 1024], [390, 844]];
const fixture = new URL('../tests/fixtures/05-fake-pii.pdf', import.meta.url).pathname;
for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 800, isMobile: w < 500 });
  const page = await ctx.newPage();
  await page.goto('http://localhost:4173/');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${w}-1-home.png` });
  await page.getByTestId('file-input').setInputFiles(fixture);
  await page.getByTestId('findings-summary').waitFor({ state: 'attached', timeout: 20000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${w}-2-workspace.png` });
  if (w < 768) {
    await page.getByRole('button', { name: /Findings \(/ }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${w}-3-findings-sheet.png` });
    await page.getByRole('button', { name: 'Redact all 7' }).click();
    await page.getByRole('button', { name: 'Done' }).last().click();
  } else {
    if (w < 1024) {
      await page.getByRole('button', { name: /Findings \(/ }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${w}-3-findings-open.png` });
    }
    await page.getByRole('button', { name: 'Redact all 7' }).click();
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
