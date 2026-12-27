import { expect, test, type Page } from '@playwright/test';
import { openExport } from '../e2e/exportHelpers.ts';
import { collectCspViolations, drawBox, expectPageRendered, fixturePath } from '../e2e/helpers.ts';

/** Runs in every phone browser's engine (see playwright.phones.config.ts), so nothing here may rely on one of them. */

async function open(page: Page, ...names: string[]) {
  // A one-time offer that comes up after the first file. How soon depends on the browser, so it's put away whenever it shows.
  const note = page.getByTestId('layouts-note');
  await page.addLocatorHandler(note, () => note.getByRole('button', { name: 'Not now' }).tap());
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(names.map(fixturePath));
  await expectPageRendered(page, 1);
}

const tabs = (page: Page) => page.getByTestId('file-tab');

/** Nothing is wider than the screen, and everything to tap is big enough for a finger. */
async function expectFits(page: Page) {
  const wrong = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} wide on a ${innerWidth} screen`);
    for (const el of document.querySelectorAll('[data-testid=file-tab], [data-testid=all-files], [data-testid=next-file], [data-testid=files-row] button, [role=toolbar] button')) {
      const { width, height } = el.getBoundingClientRect();
      if (width && Math.min(width, height) < 44) out.push(`${el.getAttribute('aria-label') ?? el.textContent} is ${width}x${height}`);
    }
    const strip = document.querySelector('[data-testid=file-strip]')?.getBoundingClientRect();
    const tools = document.querySelector('[role=toolbar]')?.getBoundingClientRect();
    const pages = document.querySelector('[data-testid=page-scroller]')?.getBoundingClientRect();
    if (strip?.height && tools && strip.bottom > tools.top + 1) out.push('the files cover the tools');
    if (strip?.height && pages && pages.bottom > strip.top + 1) out.push('the files cover the page');
    if (tools && tools.bottom > innerHeight + 1) out.push('the tools are off the screen');
    return out;
  });
  expect(wrong).toEqual([]);
}

test('scrolling goes through the pages, and the tag says where you are', async ({ page }) => {
  const violations = collectCspViolations(page);
  await open(page, '02-multi-page.pdf');
  await expectFits(page);
  const tag = page.getByTestId('page-tag');
  for (const n of [2, 3, 5]) {
    await page.locator(`[data-page="${n - 1}"]`).evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await expectPageRendered(page, n);
    await expect(tag).toHaveAttribute('aria-valuetext', `Page ${n} of 5`);
    await expect(tag).toHaveCSS('opacity', '1');
  }
  await expect(tag).toHaveCSS('opacity', '0', { timeout: 5000 });
  expect(violations).toEqual([]);
});

test('every file is one tap away, and Back closes the list', async ({ page }) => {
  await open(page, '02-multi-page.pdf', '05-fake-pii.pdf', '01-one-page-text.pdf');
  await expect(tabs(page)).toHaveCount(3);
  await expectFits(page);
  await drawBox(page, 1, { x: 0.2, y: 0.2 }, { x: 0.6, y: 0.24 });
  await expect(page.getByTestId('box-count')).toHaveText('1 box');

  await tabs(page).nth(1).tap();
  await expect(tabs(page).nth(1)).toHaveAttribute('aria-current', 'true');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');

  // After the last page comes the next file.
  await page.getByTestId('page-scroller').evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await page.getByTestId('next-file').tap();
  await expect(tabs(page).nth(2)).toHaveAttribute('aria-current', 'true');
  await expectPageRendered(page, 1);

  const list = page.getByTestId('files-row');
  await page.getByTestId('all-files').tap();
  await expect(list.getByTestId('file-preview')).toHaveCount(3);
  await expectFits(page);
  await page.goBack();
  await expect(list).toBeHidden();
  await page.getByTestId('all-files').tap();
  await list.getByTestId('file-preview').first().getByRole('button').tap();
  await expect(list).toBeHidden();
  await expect(tabs(page).first()).toHaveAttribute('aria-current', 'true');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
});

test('the Export switch says which files go, and the export finishes', async ({ page }) => {
  await open(page, '01-one-page-text.pdf', '02-multi-page.pdf');
  await page.getByRole('button', { name: 'Add box' }).tap();
  const dialog = await openExport(page);
  const all = dialog.getByRole('radio', { name: 'All 2 files' });
  const only = dialog.getByRole('radio', { name: 'Only the open file' });
  await all.check();
  await expect(only).not.toBeChecked();
  await only.check();
  await expect(all).not.toBeChecked();
  await expect(dialog.getByTestId('export-summary')).toContainText('1 file,');
  await expectFits(page);
  await page.getByTestId('export-start').tap();
  await expect(page.getByRole('heading', { name: /ready to share/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('next-after-download')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('QR codes and barcodes are found', async ({ page }) => {
  await open(page, '20-codes-and-photos.pdf');
  // Page 1 has one of each, marked where they are.
  await expect(page.locator('[data-page="0"] [data-candidate-id^=barcode-]')).toHaveCount(2, { timeout: 45_000 });
});

test('taps answer quickly while a long file is still being checked', async ({ page }) => {
  await open(page, '12-large-100-pages.pdf', '05-fake-pii.pdf');
  const times = await page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    const took: number[] = [];
    for (let i = 0; i < 9; i++) {
      await new Promise((r) => setTimeout(r, 400));
      const start = performance.now();
      const tab = document.querySelectorAll<HTMLElement>('[data-testid=file-tab]')[(i + 1) % 2];
      tab.click();
      while (tab.getAttribute('aria-current') !== 'true') await frame();
      await frame();
      took.push(Math.round(performance.now() - start));
    }
    return took.sort((a, b) => a - b);
  });
  console.log(`${test.info().project.name}: 9 file changes took ${times.join(', ')} ms`);
  // The middle one: other tests share the machine and can hold up one or two,
  // but work that blocks the page (as the QR code check once did) slows most.
  expect(times[4]).toBeLessThan(300);
});

for (const [width, height] of [[320, 568], [360, 640], [430, 932], [844, 390], [768, 1024]]) {
  test(`fits a ${width} by ${height} screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, '02-multi-page.pdf', '05-fake-pii.pdf', '01-one-page-text.pdf');
    await expectFits(page);
    await page.getByTestId('all-files').tap();
    await expect(page.getByTestId('files-row')).toBeVisible();
    await expectFits(page);
    // Turning the phone with the list open. (A tablet on its side gets the computer's layout.)
    await page.setViewportSize({ width: height, height: width });
    if (height < 1024) await expectFits(page);
  });
}
