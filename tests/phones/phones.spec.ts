import { expect, test, type Locator, type Page } from '@playwright/test';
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
  const wrong = () => page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} wide on a ${innerWidth} screen`);
    for (const el of document.querySelectorAll('[data-testid=file-tab], [data-testid=all-files], [data-testid=next-file], [data-testid=files-row] button, [role=toolbar] button')) {
      const { width, height } = el.getBoundingClientRect();
      if (width && Math.round(Math.min(width, height)) < 44) out.push(`${el.getAttribute('aria-label') ?? el.textContent} is ${width}x${height}`);
    }
    const strip = document.querySelector('[data-testid=file-strip]')?.getBoundingClientRect();
    const tools = document.querySelector('[role=toolbar]')?.getBoundingClientRect();
    const pages = document.querySelector('[data-testid=page-scroller]')?.getBoundingClientRect();
    if (strip?.height && tools && strip.bottom > tools.top + 1) out.push('the files cover the tools');
    if (strip?.height && pages && pages.bottom > strip.top + 1) out.push('the files cover the page');
    if (tools && tools.bottom > innerHeight + 1) out.push('the tools are off the screen');
    return out;
  });
  await expect.poll(wrong).toEqual([]);
}

test('scrolling goes through the pages, and the tag says where you are', async ({ page }) => {
  const violations = collectCspViolations(page);
  await open(page, '02-multi-page.pdf');
  await expectFits(page);
  const tag = page.getByTestId('page-tag');
  for (const n of [2, 3, 5]) {
    // Watched from inside the page, and kept moving by a pixel as a finger would: the
    // tag fades 1.4 s after the pages stop, and Safari's engine can take longer than
    // that to draw its first pages on a test machine.
    const { shown, took, longest } = await page.locator(`[data-page="${n - 1}"]`).evaluate(async (e) => {
      const tag = document.querySelector('[data-testid=page-tag]')!;
      const pages = document.querySelector('[data-testid=page-scroller]')!;
      const start = performance.now();
      let last = start;
      let longest = 0;
      let shown = false;
      e.scrollIntoView({ block: 'start' });
      for (let frame = 0; !shown && last - start < 15_000; frame++) {
        await new Promise(requestAnimationFrame);
        longest = Math.max(longest, performance.now() - last);
        last = performance.now();
        shown = Number(getComputedStyle(tag).opacity) > 0.9;
        pages.scrollTop += frame % 2 ? 1 : -1;
      }
      return { shown, took: Math.round(last - start), longest: Math.round(longest) };
    });
    console.log(`${test.info().project.name}: page ${n}, tag seen after ${took} ms, longest frame ${longest} ms`);
    expect(shown).toBe(true);
    await expect(tag).toHaveAttribute('aria-valuetext', `Page ${n} of 5`);
    await expectPageRendered(page, n);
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

test('a file reopens at the page it was left at', async ({ page }) => {
  await open(page, '02-multi-page.pdf', '01-one-page-text.pdf');
  await page.getByTestId('page-scroller').evaluate((e) => (e.scrollTop = (e.querySelector('[data-page="3"]') as HTMLElement).offsetTop));
  await expect(page.getByTestId('page-tag')).toHaveAttribute('aria-valuenow', '4');
  await tabs(page).nth(1).tap();
  await expect(page.getByTestId('page-tag')).toHaveCount(0);
  await tabs(page).first().tap();
  await expect(page.locator('[data-page="3"]')).toBeInViewport({ ratio: 0.4 });
  await expect(page.getByTestId('page-tag')).toHaveAttribute('aria-valuenow', '4');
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

test('every window darkens the page behind it, and a tap outside closes it', async ({ page }) => {
  await open(page, '05-fake-pii.pdf', '02-multi-page.pdf', '11-password-protected.pdf');
  const button = (name: string | RegExp) => page.getByRole('button', { name }).first();
  /** Taps the darkened part at this height, and checks the window is gone. */
  const outside = async (window: Locator, y = 24) => {
    await expect(window).toBeVisible();
    const x = 24;
    const shade = () => page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)!).backgroundColor, [x, y]);
    await expect.poll(shade).toMatch(/0\.55\)$/);
    await page.touchscreen.tap(x, y);
    await expect(window).toBeHidden();
  };
  await page.getByTestId('all-files').tap();
  await outside(page.getByTestId('files-row'));
  await page.getByTestId('zoom-chip').tap();
  await outside(page.getByRole('group', { name: 'Zoom presets' }));
  await expect(button(/^Review/)).toContainText('7', { timeout: 30_000 });
  await button(/^Review/).tap();
  await outside(page.getByTestId('review-carousel'), 200);
  await button(/^Review/).tap();
  await button('List').tap();
  await outside(page.locator('#suggestions'));

  await button('Add box').tap();
  await openExport(page);
  const dialog = page.getByRole('dialog', { name: 'Export' });
  await dialog.getByRole('radio', { name: 'Only the open file' }).check();
  await dialog.getByRole('combobox', { name: 'Page size' }).tap();
  await outside(page.getByRole('listbox'));
  await expect(dialog).toBeVisible();
  await outside(dialog, 8);
  // Nothing chosen so far is lost.
  await openExport(page);
  await expect(dialog.getByRole('radio', { name: 'Only the open file' })).toBeChecked();
  await outside(dialog, 8);

  // A locked file: put away, and brought back with what was typed.
  await tabs(page).nth(2).tap();
  const unlock = page.getByRole('dialog', { name: /password/i });
  await unlock.getByRole('textbox', { name: 'Password' }).fill('half');
  await outside(unlock);
  await button('Enter the password').tap();
  await expect(unlock.getByRole('textbox', { name: 'Password' })).toHaveValue('half');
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
  // The middle one: a busy test machine can hold up one or two, but work that
  // blocks the page (as the QR code check once did) slows most of them.
  // Safari's engine draws without a graphics chip on a test machine, and an iPad's
  // screen is four times a phone's. (With the check back on the page, the middle
  // one is over 600 on the iPhone even on a fast machine.)
  const limit: Record<string, number> = { iphone: 600, 'iphone-small': 600, ipad: 900 };
  expect(times[4]).toBeLessThan(limit[test.info().project.name] ?? 300);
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
