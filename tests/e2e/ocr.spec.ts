import { expect, test, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test.setTimeout(120_000);

test('mixed page: warns about the image, then OCR finds the PAN, name and DOB inside it', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openFixture(page, '19-mixed-text-and-card-image.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(page.getByTestId('image-warning')).toContainText('Page 1 also has images');
  await expect(page.getByTestId('image-region')).toHaveCount(1);
  // Before OCR: only the PAN in the real text is found.
  await expect(panel.locator('[data-category=pan]')).toHaveCount(1);

  await panel.getByRole('button', { name: 'Read text in images (OCR)' }).click();
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await panel.getByRole('button', { name: 'Show values' }).click();
  await expect(page.getByTestId('image-region')).toHaveCount(0);

  const fromImage = panel.locator('[data-testid=suggestion]', { hasText: 'Read from image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: '14/08/1995' })).toHaveCount(1);

  // OCR assets came from our own site only.
  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, r.url()).toBe(origin);
  }
});

test('scanned payslip: OCR finds identifiers on a page with no text layer', async ({ page }) => {
  await openFixture(page, '18-scanned-payslip.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('scan-warning')).toBeVisible();
  const panel = page.getByTestId('suggestions-panel');
  await panel.getByRole('button', { name: 'Read text in images (OCR)' }).click();
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await panel.getByRole('button', { name: 'Show values' }).click();
  for (const value of [FAKE.pan, FAKE.email, FAKE.creditCard]) {
    await expect(panel.locator('[data-testid=suggestion]', { hasText: value })).toHaveCount(1);
  }
  // Decoys still rejected when read by OCR.
  await expect(panel.locator('[data-testid=suggestion]', { hasText: '1112' })).toHaveCount(0);
});

test('photocopied ID card with bilingual labels: OCR finds the PAN, name and date of birth', async ({ page }) => {
  await openFixture(page, '23-photocopied-id-card.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await panel.getByRole('button', { name: 'Read text in images (OCR)' }).click();
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await panel.getByRole('button', { name: 'Show values' }).click();
  const fromImage = panel.locator('[data-testid=suggestion]', { hasText: 'Read from image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: '14/08/1995' })).toHaveCount(1);
});
