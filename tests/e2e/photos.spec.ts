import { expect, test, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { scan } from './a11y-scan.ts';
import { downloadOutput, exportAndPreview } from './exportHelpers.ts';
import { expectPageRendered, fixturePath } from './helpers.ts';

test.setTimeout(120_000);

async function openFiles(page: import('@playwright/test').Page, names: string[]) {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(names.map(fixturePath));
}

test('a sideways phone photo opens upright as a PDF, is read, and its location and camera details never reach the file', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg']);
  const first = await expectPageRendered(page, 1);
  // The camera saved it on its side; the page comes out upright (wider than tall, like the card).
  const box = (await first.boundingBox())!;
  expect(box.width).toBeGreaterThan(box.height);
  await expect(page.getByText('25-card-photo-sideways.pdf')).toBeVisible();

  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  const panel = page.getByTestId('suggestions-panel');
  const fromImage = panel.locator('[data-testid=suggestion]', { hasText: 'read from an image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: '14/08/1995' })).toHaveCount(1);

  await panel.getByRole('button', { name: /^Redact all/ }).click();
  await exportAndPreview(page);
  const { bytes, name } = await downloadOutput(page);
  expect(name).toMatch(/\.pdf$/);
  const text = bytes.toString('latin1');
  expect(text.startsWith('%PDF-')).toBe(true);
  // The photo's EXIF block (camera name, GPS) was dropped when the picture was redrawn.
  expect(text).not.toContain('FAKECAM');
  expect(text).not.toContain('Exif');
});

test('an iPhone HEIC photo opens (decoder loaded from this site only) and is read', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openFiles(page, ['26-card-photo.heic']);
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  const fromImage = page.getByTestId('suggestions-panel').locator('[data-testid=suggestion]', { hasText: 'read from an image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, r.url()).toBe(origin);
  }
});

test('several photos at once: One PDF makes a page of each, in the order picked', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg', '27-payslip-screenshot.png']);
  await expect(page.getByRole('dialog', { name: 'One PDF, or separate files?' })).toBeVisible();
  await scan(page, 'One PDF, or separate files');
  await page.getByRole('button', { name: /^One PDF/ }).click();
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 2');
  const first = (await page.getByTestId('page-1').boundingBox())!;
  const second = (await page.getByTestId('page-2').boundingBox())!;
  expect(first.width).toBeGreaterThan(first.height); // the card
  expect(second.height).toBeGreaterThan(second.width); // the payslip
});

test('several photos at once: Separate files keeps each on its own', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg', '27-payslip-screenshot.png']);
  await page.getByRole('button', { name: /^Separate files/ }).click();
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('file-preview')).toHaveCount(2);
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 1');
});

test('a PDF, a Word file and a photo open together, side by side', async ({ page }) => {
  await openFiles(page, ['01-one-page-text.pdf', '28-word-letter.docx', '27-payslip-screenshot.png']);
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('file-preview')).toHaveCount(3);
  for (const name of ['28-word-letter', '27-payslip-screenshot']) {
    await page.getByRole('button', { name: 'Next file' }).click();
    await expect(page.locator('[data-testid=files-panel] [aria-current=true]')).toContainText(name);
    await expectPageRendered(page, 1);
  }
});
