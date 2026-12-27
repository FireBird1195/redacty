/**
 * Fixes from the outside reviews (Gemini, GPT): export trade-offs and file
 * name, dialogs that hold focus, review wording.
 */
import { expect, test } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { downloadOutput, exportAndPreview } from './exportHelpers.ts';
import { scan } from './a11y-scan.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test('export says what the new file loses and lets you rename it', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  await expect(dialog.getByTestId('export-tradeoffs')).toContainText("won't have a password or a digital signature");

  const name = dialog.getByRole('textbox', { name: 'File name' });
  await expect(name).toHaveValue('redacted-document.pdf');
  await name.fill(`statement ${FAKE.pan}`);
  await expect(dialog).toContainText('seems to contain a private detail');
  await name.fill('march statement');
  await expect(dialog).toContainText("isn't reused");

  await dialog.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download').click()]);
  expect(dl.suggestedFilename()).toBe('march statement.pdf');
});

test('dialogs keep keyboard focus inside, close on Escape and hand focus back', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const opener = page.getByRole('button', { name: 'Export redacted PDF' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('the Review count says what it counts', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByRole('button', { name: 'Review 7 left' })).toBeVisible();
  await expect(page.getByTestId('keep-needed')).toContainText('suggestions, not instructions');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await expect(page.getByRole('button', { name: 'Review (all done)' })).toBeVisible();
  // Marked values are hidden in the list until asked for.
  await expect(page.getByTestId('suggestions-panel')).not.toContainText(FAKE.pan);
});

test('the side panels fold down to an icon that stays put, and the pages get the room', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  // The buttons live in the panels, not in the tool strip.
  const tools = page.getByRole('toolbar', { name: 'Redaction tools' });
  const pages = page.getByRole('complementary', { name: 'Page thumbnails' }).getByRole('button', { name: 'Pages', exact: true });
  const review = page.getByRole('complementary', { name: 'Suggested redactions' }).getByRole('button', { name: 'Review 7 left' });
  await expect(tools.getByRole('button', { name: /^(Pages|Review)/ })).toHaveCount(0);
  const width = async () => (await page.getByTestId('page-scroller').boundingBox())!.width;
  const before = { pages: await pages.boundingBox(), review: await review.boundingBox(), width: await width() };

  await pages.click();
  await review.click();
  await expect(page.getByTestId('thumbnails')).toBeHidden();
  await expect(page.getByTestId('suggestions-panel')).toBeHidden();
  expect(await width()).toBeGreaterThan(before.width + 400);
  // Same spot, so a second click undoes the first. What's left to do still shows.
  expect(await pages.boundingBox()).toEqual(before.pages);
  expect(await review.boundingBox()).toEqual(before.review);
  await expect(review).toContainText('7');
  await scan(page, 'The editor with its panels folded');

  // The keyboard stays on the button, so Enter brings the panel back.
  await expect(review).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('suggestions-panel')).toBeVisible();
  await expect(review).toHaveAttribute('aria-expanded', 'true');
});

/** Makes every pixel read-back faintly noisy, as Safari 26 and Brave do against fingerprinting. */
const NOISY_READBACK = () => {
  const real = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof real>) {
    const img = real.apply(this, args);
    for (let i = 0; i < img.data.length; i++) if (i % 4 !== 3) img.data[i] = Math.max(0, Math.min(255, img.data[i] + Math.round(Math.random() * 24 - 12)));
    return img;
  };
};

/** Hands back white for every pixel read, as some strict privacy modes do. */
const BLOCKED_READBACK = () => {
  const real = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof real>) {
    const img = real.apply(this, args);
    img.data.fill(255);
    return img;
  };
};

async function redactAllAndExport(page: import('@playwright/test').Page) {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
}

test('export works in browsers that add noise to canvas read-back (Safari 26, Brave)', async ({ page }) => {
  await page.addInitScript(NOISY_READBACK);
  await redactAllAndExport(page);
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 30_000 });
});

test('a browser that blocks canvas read-back gets a clear reason, and no file', async ({ page }) => {
  await page.addInitScript(BLOCKED_READBACK);
  await redactAllAndExport(page);
  await expect(page.getByRole('dialog', { name: 'Create redacted PDF' })).toContainText("privacy setting hides page images", { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toHaveCount(0);
});

test('an export too big for the device stops cleanly with advice, and makes no file', async ({ page }) => {
  // GPT round 3: prove the whole-document budget really stops the export.
  // The browser reports 1 GB of memory (a 96 MB budget) and every page image
  // is padded to 60 MB, so the second page passes the budget.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 1 });
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
      real.call(this, (blob) => cb(blob && type === 'image/jpeg' ? new Blob([blob, new Uint8Array(60 * 1024 * 1024)], { type }) : blob), type, quality);
    };
  });
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  await expect(dialog).toContainText('too big to export on this device', { timeout: 30_000 });
  await expect(dialog).toContainText('96 MB by page 2');
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toHaveCount(0);
});

test('a finished file over 50 MB still exports, previews and downloads', async ({ page }) => {
  // The 50 MB limit is for files people open. Page images are padded to 60 MB
  // here, on a device with room for them.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
      real.call(this, (blob) => cb(blob && type === 'image/jpeg' ? new Blob([blob, new Uint8Array(60 * 1024 * 1024)], { type }) : blob), type, quality);
    };
  });
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await exportAndPreview(page);
  await expect(page.getByTestId('preview-page-1').getByTestId('page-1')).toHaveAttribute('data-status', 'done', { timeout: 15_000 });
  const { bytes } = await downloadOutput(page);
  expect(bytes.length).toBeGreaterThan(60 * 1024 * 1024);
});
