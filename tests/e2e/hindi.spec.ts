import { expect, test, type Page } from '@playwright/test';
import { collectCspViolations, expectPageRendered, fixturePath, openFixture } from './helpers.ts';

// Hindi names and details, in a photo and in a PDF with real text. Everything
// on the two files is invented (scripts/make-hindi-fixtures.mjs).

test.setTimeout(120_000);

const suggestion = (page: Page, text: string | RegExp) => page.getByTestId('suggestions-panel').locator('[data-testid=suggestion]', { hasText: text });

test('a photo of a Hindi and English card: both names, the birth date, the address and the enrolment number are suggested', async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !/^(?:blob|data):/.test(r.url())) elsewhere.push(r.url());
  });
  const csp = collectCspViolations(page);
  await openFixture(page, '31-hindi-id-card.jpg');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await expect(suggestion(page, 'गहलोत')).toHaveCount(1);
  await expect(suggestion(page, 'Sunita Gehlot')).toHaveCount(1);
  await expect(suggestion(page, '17/07/1972')).toHaveCount(1);
  await expect(suggestion(page, '226010')).toHaveCount(1);
  await expect(suggestion(page, '1234/56789/01234')).toHaveCount(1);
  // Headings and labels stay.
  await expect(suggestion(page, /पहचान|IDENTITY|FEMALE/)).toHaveCount(0);
  expect(elsewhere).toEqual([]);
  expect(csp).toEqual([]);
});

test('a PDF with Hindi text is read from its text and as a picture, and each detail is listed once', async ({ page }) => {
  await openFixture(page, '32-hindi-certificate.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  await expect(suggestion(page, /लोकेश/)).toHaveCount(1);
  await expect(suggestion(page, /रमेश/)).toHaveCount(1);
  await expect(suggestion(page, '452001')).toHaveCount(1);
  await expect(suggestion(page, /14\/08\/1975|१४\/०८\/१९७५/)).toHaveCount(1);
  await expect(suggestion(page, '12/11/2026')).toHaveCount(0);
});

test('if the Hindi reader cannot download, the English details stay, the person is told, and Try again reads the Hindi', async ({ page }) => {
  let blocked = true;
  await page.route(/read-hindi.*\.onnx/, (route) => (blocked ? route.fulfill({ status: 503, body: 'unavailable' }) : route.continue()));
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(fixturePath('31-hindi-id-card.jpg'));
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByRole('alert')).toContainText("The Hindi part of the image reader couldn't download", { timeout: 90_000 });
  await expect(suggestion(page, '17/07/1972')).toHaveCount(1);
  await expect(suggestion(page, 'गहलोत')).toHaveCount(0);
  blocked = false;
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(suggestion(page, 'गहलोत')).toHaveCount(1, { timeout: 60_000 });
  await expect(suggestion(page, '17/07/1972')).toHaveCount(1);
  await expect(panel.getByRole('alert')).toHaveCount(0);
});

test('on a phone, a scan in English does not fetch the Hindi reader', async ({ page }) => {
  // Phones have no fine pointer, so nothing is fetched ahead of time.
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (q === '(pointer: fine)' ? ({ ...real(q), matches: false } as MediaQueryList) : real(q));
  });
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await openFixture(page, '18-scanned-payslip.pdf');
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  expect(requests.some((u) => /read-words/.test(u))).toBe(true);
  expect(requests.some((u) => /read-hindi/.test(u))).toBe(false);
});
