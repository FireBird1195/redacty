import { expect, test, type Request } from '@playwright/test';
import { expectPageRendered, fixturePath, openFixture } from './helpers.ts';

// The image reader (docTR networks on ONNX Runtime, Tesseract as fallback):
// what happens on old browsers, failed downloads, closing mid-read, and the
// promises it must keep (nothing stored, nothing sent, nothing redacted by itself).

test.setTimeout(120_000);

const fromImage = (page: import('@playwright/test').Page) =>
  page.getByTestId('suggestions-panel').locator('[data-testid=suggestion]', { hasText: 'read from an image' });

test('the page is cross-origin isolated, so the reader can use several cores', async ({ page }) => {
  await page.goto('/');
  expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);
});

test('a browser without WebAssembly vector maths gets the older reader, and still finds the details', async ({ page }) => {
  // Old iPhones (iOS 16.3 and earlier) can't run the main reader's runtime.
  await page.addInitScript(() => {
    const validate = WebAssembly.validate.bind(WebAssembly);
    WebAssembly.validate = (bytes: BufferSource) => {
      const b = new Uint8Array(bytes as ArrayBuffer);
      if (b.length === 31 && b[26] === 253) return false; // the vector-maths probe
      return validate(bytes);
    };
  });
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await openFixture(page, '19-mixed-text-and-card-image.pdf');
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await expect(fromImage(page).filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
  await expect(fromImage(page).filter({ hasText: '14/08/1995' })).toHaveCount(1);
  expect(requests.some((u) => /traineddata/.test(u))).toBe(true);
  expect(requests.some((u) => /\.onnx/.test(u))).toBe(false);
});

test('if the reader fails to download while online, the older reader takes over', async ({ page }) => {
  await page.route(/find-words.*\.onnx/, (route) => route.fulfill({ status: 503, body: 'unavailable' }));
  await openFixture(page, '19-mixed-text-and-card-image.pdf');
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await expect(fromImage(page).filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
});

test('while the reader downloads, the bar shows real megabytes; the finished pass says how many it added', async ({ page }) => {
  // Slow the biggest file down so the download is visible.
  await page.route(/ort-wasm.*\.wasm/, async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.continue();
  });
  await openFixture(page, '19-mixed-text-and-card-image.pdf');
  await expect(page.getByTestId('ocr-progress-note')).toContainText(/MB, from this site, first time only\. Nothing is uploaded\./, { timeout: 30_000 });
  await expect(page.getByTestId('ocr-done')).toContainText('3 suggestions added', { timeout: 90_000 });
});

test('closing a file while its images are being read, then opening another, shows only the new file’s finds', async ({ page }) => {
  await openFixture(page, '18-scanned-payslip.pdf');
  await expect(page.getByTestId('ocr-progress')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  await page.getByTestId('file-input').setInputFiles(fixturePath('23-photocopied-id-card.pdf'));
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  const rows = page.getByTestId('suggestions-panel').locator('[data-testid=suggestion]');
  // The payslip's email and card number must not leak into the ID card's list.
  await expect(rows.filter({ hasText: 'asha.testuser@example.com' })).toHaveCount(0);
  await expect(rows.filter({ hasText: '4111' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
});

test('a page of marks with no words: the reader finishes, adds nothing, and invents nothing', async ({ page }) => {
  await openFixture(page, '07-scanned-image-only.pdf');
  await expect(page.getByTestId('ocr-done')).toContainText('0 suggestions added', { timeout: 90_000 });
  await expect(page.getByTestId('suggestions-panel').locator('[data-testid=suggestion]')).toHaveCount(0);
});

test('reading images stores nothing on the device, sends nothing, and redacts nothing by itself', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openFixture(page, '18-scanned-payslip.pdf');
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await expect(fromImage(page)).not.toHaveCount(0);

  // Suggestions only: nothing is marked until the person taps.
  await expect(page.getByTestId('findings-summary')).toContainText('0 marked');
  await expect(page.locator('[data-testid^=redaction-box]')).toHaveCount(0);

  // Nothing kept in browser storage: no IndexedDB, no Cache Storage, no local storage.
  const stored = await page.evaluate(async () => ({
    idb: 'databases' in indexedDB ? (await indexedDB.databases()).length : 0,
    caches: 'caches' in self ? (await caches.keys()).length : 0,
    local: localStorage.length,
  }));
  expect(stored).toEqual({ idb: 0, caches: 0, local: 0 });

  // Every request: a plain GET to the site itself.
  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, r.url()).toBe(origin);
    expect(r.method(), r.url()).toBe('GET');
  }
});
