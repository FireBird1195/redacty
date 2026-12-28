import { expect, test, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { openExport } from './exportHelpers.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test.setTimeout(120_000);

test('mixed page: reads the image by itself and finds the PAN, name and DOB inside it', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openFixture(page, '19-mixed-text-and-card-image.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  // No button to press: the image pass starts on its own.
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('image-region')).toHaveCount(0);

  const fromImage = panel.locator('[data-testid=suggestion]', { hasText: 'read from an image' });
  // The card's PAN ends in Q; the reader may see the Q's small tail as a 0.
  // Either way it's suggested, and the box covers it.
  await expect(fromImage.filter({ hasText: /ABCPT1234[Q0O]/ })).toHaveCount(1);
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

test('scanned payslip: OCR runs by itself and finds identifiers on a page with no text layer', async ({ page }) => {
  await openFixture(page, '18-scanned-payslip.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('scan-warning')).toBeVisible();
  const panel = page.getByTestId('suggestions-panel');
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  for (const value of [FAKE.pan, FAKE.email, FAKE.creditCard]) {
    await expect(panel.locator('[data-testid=suggestion]', { hasText: value })).toHaveCount(1);
  }
  // Decoys still rejected when read by OCR.
  await expect(panel.locator('[data-testid=suggestion]', { hasText: '1112' })).toHaveCount(0);
});

test('tilted scan: the page is straightened before OCR and the identifiers are still found', async ({ page }) => {
  await openFixture(page, '24-tilted-scan.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  for (const value of [FAKE.pan, FAKE.email, FAKE.creditCard]) {
    await expect(panel.locator('[data-testid=suggestion]', { hasText: value })).toHaveCount(1);
  }
});

test('photocopied ID card with bilingual labels: OCR finds the PAN, name and date of birth', async ({ page }) => {
  await openFixture(page, '23-photocopied-id-card.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  const fromImage = panel.locator('[data-testid=suggestion]', { hasText: 'read from an image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: '14/08/1995' })).toHaveCount(1);
});

test('the deeper scan runs by itself, lists nothing twice and keeps decisions', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');
  await panel.getByRole('button', { name: `Redact ${FAKE.pan}` }).click();
  const deeper = panel.getByTestId('deep-scan');
  await expect(deeper).toContainText('Scanning deeper. You can export any time.');
  // Export is ready meanwhile, and says nothing about waiting.
  await openExport(page);
  await expect(page.getByTestId('export-start')).toBeEnabled();
  await expect(page.getByTestId('export-notice')).not.toContainText('Still');
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(deeper).toHaveAttribute('data-status', 'done', { timeout: 90_000 });
  await expect(deeper).toContainText('nothing new found');
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');
  // Marked values are hidden in the list, so count by category: still one PAN, still marked.
  await expect(panel.locator('[data-testid=suggestion][data-category=pan]')).toHaveCount(1);
  await expect(page.locator('[data-category=pan]')).toHaveAttribute('data-status', 'accepted');
  // "Show" brings the hidden value back.
  await panel.locator('[data-category=pan]').getByRole('button', { name: 'Show this detail' }).click();
  await expect(panel.locator('[data-category=pan]')).toContainText(FAKE.pan);
});

test('a coloured panel with the page text over it: each detail is suggested once, labels and "NOT REGISTERED" are not', async ({ page }) => {
  await openFixture(page, '30-demat-summary.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('still to review', { timeout: 60_000 });
  await expect(panel.getByTestId('findings-summary')).not.toContainText('Looking for', { timeout: 60_000 });
  // The panel is a background: no photo suggestion, nothing read twice from it.
  await expect(panel.locator('[data-category=image]')).toHaveCount(0);
  await expect(panel.locator('[data-testid=suggestion]', { hasText: 'read from an image' })).toHaveCount(0);
  for (const text of ['REGISTERED EMAIL', 'REGISTERED MOBILE', 'NOT REGISTERED', 'Not Registered']) {
    await expect(panel.locator('[data-testid=suggestion]', { hasText: text })).toHaveCount(0);
  }
  // The broker and the bank are company names, suggested too.
  for (const value of [FAKE.name, FAKE.email, '9876543210', '10234567', 'SBIN0001234', '30123456789', 'EXAMPLE SECURITIES LIMITED', 'STATE BANK OF INDIA']) {
    await expect(panel.locator('[data-testid=suggestion]', { hasText: value })).toHaveCount(1);
  }
  // One outline per detail on the page.
  await expect(page.getByTestId('suggestion-outline')).toHaveCount(8);
});
