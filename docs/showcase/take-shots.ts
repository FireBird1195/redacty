// Takes the app pictures used in the LinkedIn showcase deck, from the built
// app, using only made-up documents:
//   npm run build && node docs/showcase/take-shots.ts
// To redo some of them, name them: node docs/showcase/take-shots.ts editor phone
// Parts: editor, phone, hindi, files. Then run build-deck.cjs.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { preview } from 'vite';
import { makePayslip } from '../../tests/scorecard/payslips.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = (name: string) => join(root, 'docs/showcase/assets', name);
const only = process.argv.slice(2);
const wants = (part: string) => !only.length || only.includes(part);

const server = await preview({ root, preview: { port: 4189 }, logLevel: 'error' });
const url = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });

/** A new tab at twice the pixels, without the one-time hints. */
async function open(width: number, height: number): Promise<Page> {
  const phone = width < 500;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: phone,
    hasTouch: phone,
    bypassCSP: true, // only so the style below is allowed in
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.addStyleTag({ content: '[data-testid=draw-hint],[data-testid=layouts-note],[data-testid=page-tag]{display:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

type Clip = { x: number; y: number; width: number; height: number };
const shoot = async (page: Page, name: string, clip?: Clip) => {
  await page.waitForTimeout(900);
  await page.screenshot({ path: out(name), type: 'jpeg', quality: 90, clip });
  console.log(name);
};

const sample = async (page: Page) => {
  await page.getByRole('button', { name: 'sample payslip' }).click();
  await page.getByTestId('suggestion-outline').first().waitFor({ timeout: 30_000 });
  // The deeper scan runs by itself for a few seconds, with a note while it does.
  await page.waitForTimeout(1500);
  await page.getByText('Scanning deeper').waitFor({ state: 'hidden', timeout: 40_000 });
};

if (wants('editor')) {
  const page = await open(1280, 800);
  await sample(page);
  await shoot(page, 'editor.jpg');
  await page.context().close();
}

if (wants('phone')) {
  const page = await open(390, 844);
  await sample(page);
  await shoot(page, 'phone-editor.jpg');
  await page.context().close();
}

if (wants('hindi')) {
  // Only the card itself, before and after, so the panels round it can change.
  const page = await open(1440, 1000);
  await page.getByTestId('file-input').setInputFiles(join(root, 'tests/fixtures/31-hindi-id-card.jpg'));
  await page.getByTestId('ocr-done').waitFor({ timeout: 90_000 });
  const box = (await page.getByTestId('page-1').boundingBox())!;
  const clip = { x: box.x + box.width * 0.06, y: box.y + box.height * 0.165, width: box.width * 0.88, height: box.height * 0.67 };
  await shoot(page, 'hindi-found.jpg', clip);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: /^Redact All \d+/ }).click();
  await shoot(page, 'hindi-hidden.jpg', clip);
  await page.context().close();
}

if (wants('files')) {
  const page = await open(1280, 860);
  const slips = await Promise.all(Array.from({ length: 6 }, (_, n) => makePayslip('columns', n)));
  await page.getByTestId('file-input').setInputFiles(
    slips.map((s, n) => ({ name: `payslip-${String(n + 1).padStart(2, '0')}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(s.bytes) })),
  );
  await page.getByTestId('suggestion-outline').first().waitFor({ timeout: 30_000 });
  const listed = page.getByTestId('file-preview');
  while ((await listed.filter({ hasText: 'Reading…' }).count()) > 0) await page.waitForTimeout(200);
  await page.getByTestId('redact-all-files').click();
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('radio', { name: 'One PDF' }).check({ force: true });
  // Only the pages, going into one PDF.
  const pages = (await page.getByTestId('export-pages').boundingBox())!;
  await shoot(page, 'files.jpg', { x: pages.x + pages.width / 2 - 262, y: pages.y + 14, width: 524, height: 524 });
  await page.context().close();
}
await browser.close();
await server.close();
