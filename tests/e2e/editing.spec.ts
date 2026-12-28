import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { downloadOutput, exportAndPreview, hasTool, run } from './exportHelpers.ts';
import { atRest, drawBox, expectPageRendered, goToPage, openFixture, pageBox, storedRects } from './helpers.ts';

test.setTimeout(90_000);
const poppler = hasTool('pdfinfo');

/** Share of dark pixels on each page of a PDF, measured by poppler (a separate engine). */
function darkShare(pdfPath: string): number[] {
  const dir = mkdtempSync(join(tmpdir(), 'redacty-dark-'));
  run('pdftoppm', ['-r', '30', '-gray', pdfPath, join(dir, 'p')]);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.pgm'))
    .sort()
    .map((f) => {
      const buf = readFileSync(join(dir, f));
      // PGM header: P5\n<w> <h>\n255\n then one byte per pixel.
      const header = buf.toString('latin1', 0, 50).match(/^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/)!;
      const pixels = buf.subarray(header[0].length);
      let dark = 0;
      for (const v of pixels) if (v < 40) dark++;
      return dark / pixels.length;
    });
}

test('turning a page changes its shape, keeps boxes on the content, and undo turns it back', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.1, y: 0.1 }, { x: 0.4, y: 0.2 });
  const before = await storedRects(page);
  const portrait = await pageBox(page, 1);
  expect(portrait.height).toBeGreaterThan(portrait.width);

  await page.getByRole('button', { name: 'Rotate right, page 1' }).click();
  await expectPageRendered(page, 1);
  await atRest(page);
  const landscape = await pageBox(page, 1);
  expect(landscape.width).toBeGreaterThan(landscape.height);
  // Stored geometry is unchanged: the box is tied to the content, not the screen.
  expect(await storedRects(page)).toEqual(before);
  // On screen, the box moved to the top-right corner, where that content now is.
  const box = (await page.getByTestId('redaction-box').boundingBox())!;
  expect(box.x - landscape.x).toBeGreaterThan(landscape.width * 0.7);

  await page.getByRole('button', { name: 'Undo' }).click();
  await atRest(page);
  const back = await pageBox(page, 1);
  expect(back.height).toBeGreaterThan(back.width);
});

test('a turned page exports turned', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Rotate left, page 1' }).click();
  await exportAndPreview(page);
  await expect(page.locator('[data-check=page-sizes]')).toHaveAttribute('data-passed', 'true');
  const { path } = await downloadOutput(page);
  test.skip(!poppler, 'poppler-utils not installed');
  const [w, h] = run('pdfinfo', [path]).match(/Page size:\s+([\d.]+) x ([\d.]+)/)!.slice(1).map(Number);
  expect(w).toBeGreaterThan(h);
});

test('removed pages are left out of the export, and the last page cannot be removed', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await goToPage(page, 2);
  await page.getByRole('button', { name: 'Remove page 2' }).click();
  await expect(page.getByTestId('removed-2')).toBeVisible();
  await goToPage(page, 4);
  await page.getByRole('button', { name: 'Remove page 4' }).click();
  await page.getByRole('button', { name: 'Put page 4 back' }).first().click();
  await expect(page.getByTestId('removed-4')).toHaveCount(0);

  await exportAndPreview(page);
  await expect(page.locator('[data-check=page-count]')).toContainText('4 pages');
  const { path } = await downloadOutput(page);
  if (poppler) {
    expect(run('pdfinfo', [path])).toMatch(/Pages:\s+4\b/);
    // The page-2 marker text is gone from the output's rendered pages too: check via page count only,
    // since output pages have no text by design.
  }
  await page.getByRole('button', { name: 'Back to editing' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByRole('button', { name: 'Remove page 1' })).toBeDisabled();
});

test('black out page covers the whole page in the export', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Black out page 1' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  expect(await storedRects(page)).toEqual([{ x: 0, y: 0, width: 1, height: 1 }]);
  await exportAndPreview(page);
  const { path } = await downloadOutput(page);
  test.skip(!hasTool('pdftoppm'), 'poppler-utils not installed');
  const shares = darkShare(path);
  expect(shares[0]).toBeGreaterThan(0.99);
  expect(shares[1]).toBeLessThan(0.5);
});

test('a selected box can be moved, resized and nudged with the keyboard, each as one undo step', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.1, y: 0.3 }, { x: 0.3, y: 0.35 });
  const [start] = await storedRects(page);
  const boxEl = page.getByTestId('redaction-box');
  await boxEl.click();
  await expect(page.getByTestId('resize-se')).toBeVisible();

  // Move: drag the body right by 20% of the page width.
  const p = await pageBox(page, 1);
  const b = (await boxEl.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + p.width * 0.1, b.y + b.height / 2, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2 + p.width * 0.2, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
  let [now] = await storedRects(page);
  expect(now.x - start.x).toBeCloseTo(0.2, 1);
  expect(now.width).toBeCloseTo(start.width, 3);
  await expect(page.getByTestId('box-count')).toHaveText('1 box');

  // Resize: drag the bottom-right handle down and right.
  const h = (await page.getByTestId('resize-se').boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + p.width * 0.1, h.y + h.height / 2 + p.height * 0.05, { steps: 5 });
  await page.mouse.up();
  [now] = await storedRects(page);
  expect(now.width - start.width).toBeCloseTo(0.1, 1);
  expect(now.height - start.height).toBeCloseTo(0.05, 1);

  // Keyboard: arrow moves the focused box by half a percent.
  await boxEl.focus();
  const beforeKey = (await storedRects(page))[0];
  await page.keyboard.press('ArrowLeft');
  [now] = await storedRects(page);
  expect(beforeKey.x - now.x).toBeCloseTo(0.005, 3);

  // Three undo steps return the box to where it was drawn.
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Undo' }).click();
  expect(await storedRects(page)).toEqual([start]);
});

test('thumbnails jump to a page and show removed pages', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  // Thumbnails start open on wide screens; the icon in the panel folds them away and brings them back.
  const filesToggle = page.getByRole('button', { name: 'Files', exact: true });
  await expect(filesToggle).toHaveAttribute('aria-expanded', 'true');
  await filesToggle.click();
  await expect(filesToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('thumbnails')).toBeHidden();
  await filesToggle.click();
  const thumbs = page.getByTestId('thumbnails');
  // Page 1 is the file's picture, with the name right under it. The other pages follow.
  await expect(thumbs.getByRole('button')).toHaveCount(4);
  const cover = page.getByTestId('file-cover');
  await expect(cover.getByRole('button', { name: 'Go to page 1' })).toHaveAttribute('aria-current', 'page');
  const under = async () => (await page.getByTestId('file-preview').getByText('02-multi-page.pdf').boundingBox())!.y;
  const picture = (await cover.boundingBox())!;
  expect(await under()).toBeGreaterThanOrEqual(picture.y + picture.height);
  expect(await under()).toBeLessThan((await thumbs.boundingBox())!.y);
  await goToPage(page, 3);
  await page.getByRole('button', { name: 'Remove page 3' }).click();
  await expect(thumbs.getByRole('button', { name: 'Go to page 3 (removed)' })).toBeVisible();
  await thumbs.getByRole('button', { name: /Go to page 4/ }).click();
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 4 of 5');
  await cover.getByRole('button', { name: 'Go to page 1' }).click();
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 5');
  await page.getByRole('button', { name: 'Remove page 1' }).click();
  await expect(cover.getByRole('button', { name: 'Go to page 1 (removed)' })).toBeVisible();
});
