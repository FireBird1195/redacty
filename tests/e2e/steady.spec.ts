/** The editor keeps its shape: one file or many, and while the next one opens. */
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from '@cantoo/pdf-lib';
import { expectPageRendered, fixturePath } from './helpers.ts';

// Scrollbars that take up room, as on Windows: they mustn't change the page's size either.
test.use({ launchOptions: { executablePath: process.env.CHROME_PATH || undefined, ignoreDefaultArgs: ['--hide-scrollbars'] } });

const place = (page: Page) =>
  page.evaluate(() => {
    const at = (selector: string) => {
      const b = [...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
      return b ? [Math.round(b.x), Math.round(b.width)] : null;
    };
    return {
      page: at('[data-testid=page-1], [data-testid=page-stand-in]'),
      files: at('[data-testid=files-panel]'),
      review: at('aside[aria-label="Suggested redactions"]'),
      find: at('[role=toolbar] button[aria-label=Find]'),
      removePage: at('[role=toolbar] button[aria-label^="Remove page"]'),
      addFiles: at('[data-testid=add-files] svg'),
    };
  });

for (const width of [1024, 1280, 1440, 820]) {
  test(`${width} px wide: adding a file and moving between files move nothing`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(fixturePath('01-one-page-text.pdf'));
    await expectPageRendered(page, 1);
    const one = await place(page);
    expect(one.page).not.toBeNull();
    await page.getByTestId('more-files').setInputFiles(['28-word-letter.docx', '31-hindi-id-card.jpg'].map(fixturePath));
    const larger = width >= 1024;
    const files = larger ? page.getByTestId('files-panel').getByTestId('file-preview') : page.getByTestId('file-tab');
    await expect(files).toHaveCount(3);
    expect(await place(page)).toEqual(one);

    // Every frame, from one file to the next: a page is always there, and always as wide.
    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const look = () => {
        const b = document.querySelector('[data-testid=page-1], [data-testid=page-stand-in]')?.getBoundingClientRect();
        const review = [...document.querySelectorAll('aside[aria-label="Suggested redactions"]')].some((e) => e.getBoundingClientRect().width > 0);
        seen.add(b ? `${Math.round(b.x)} ${Math.round(b.width)} ${review}` : 'no page');
        requestAnimationFrame(look);
      };
      look();
    });
    await page.emulateMedia({ reducedMotion: 'reduce' }); // the page slides in otherwise
    for (const n of [1, 2]) {
      await (larger ? files.nth(n).getByRole('button').first() : files.nth(n)).click();
      await expect(page.getByText(`File ${n + 1} of 3:`)).toBeAttached();
      await expectPageRendered(page, 1);
      expect(await place(page)).toEqual(one);
    }
    const seen = await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
    expect(seen).toEqual([`${one.page!.join(' ')} ${larger}`]);
  });
}

/** A made-up receipt: a page much taller than A4. */
async function receipt() {
  const doc = await PDFDocument.create();
  doc.addPage([226, 700]).drawText('Thank you', { x: 20, y: 640, size: 12 });
  return { name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

test('a long page is no taller than A4, in the middle, and the stand-in for it is the same size', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(fixturePath('01-one-page-text.pdf'));
  await expectPageRendered(page, 1);
  const box = async () => (await page.getByTestId('page-1').boundingBox())!;
  const a4 = await box();
  await page.getByTestId('more-files').setInputFiles([await receipt()]);
  const files = page.getByTestId('files-panel').getByTestId('file-preview');
  await expect(files.nth(1)).toHaveAttribute('data-status', 'Ready', { timeout: 30_000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const seen = new Set<string>();
    Object.assign(window, { seen });
    const look = () => {
      const b = document.querySelector('[data-testid=page-1], [data-testid=page-stand-in]')?.getBoundingClientRect();
      seen.add(b ? `${Math.round(b.x)} ${Math.round(b.width)}` : 'no page');
      requestAnimationFrame(look);
    };
    look();
  });
  await files.nth(1).getByRole('button').click();
  await expect(page.getByText('File 2 of 2:')).toBeAttached();
  await expectPageRendered(page, 1);
  const long = await box();
  expect(long.width).toBeLessThan(a4.width);
  expect(long.height).toBeLessThan(a4.height * 1.01);
  expect(long.x + long.width / 2).toBeCloseTo(a4.x + a4.width / 2, 0);
  // Only ever the first file's size, then this one's.
  const seen = await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
  expect(seen).toEqual([a4, long].map((b) => `${Math.round(b.x)} ${Math.round(b.width)}`));
});

test('"Redact All" is in the same place for a PDF, a scan and a Word file, before and after it is pressed', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const tops: number[] = [];
  for (const name of ['05-fake-pii.pdf', '18-scanned-payslip.pdf', '28-word-letter.docx']) {
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(fixturePath(name));
    const panel = page.getByTestId('suggestions-panel');
    const top = async (button: RegExp) => Math.round((await panel.getByRole('button', { name: button }).boundingBox())!.y);
    await expect(panel.getByRole('button', { name: /^Redact All/ })).toBeVisible({ timeout: 60_000 });
    tops.push(await top(/^Redact All/));
    await panel.getByRole('button', { name: /^Redact All/ }).click();
    await expect(panel.getByRole('button', { name: 'Undo All' })).toBeVisible();
    tops.push(await top(/^Undo All/));
  }
  expect(new Set(tops).size, tops.join(' ')).toBe(1);
});
