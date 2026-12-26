import { expect, test } from '@playwright/test';
import { FIXTURE_PASSWORD } from '../../scripts/fixture-values.ts';
import { collectCspViolations, expectPageRendered, openFixture } from './helpers.ts';

test('opens a multi-page PDF and navigates between pages', async ({ page }) => {
  const csp = collectCspViolations(page);
  await openFixture(page, '02-multi-page.pdf');
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 5');
  for (let i = 1; i <= 5; i++) await expect(page.getByTestId(`page-${i}`)).toBeAttached();
  await expectPageRendered(page, 1);

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 2 of 5');
  await expectPageRendered(page, 2);
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 5');
  expect(csp).toEqual([]);
});

test('the rendered canvas actually contains the page drawing', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  const el = await expectPageRendered(page, 1);
  const darkPixels = await el.locator('canvas').evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 100) dark++;
    return dark;
  });
  expect(darkPixels).toBeGreaterThan(500); // text was drawn, not a blank page
});

test('respects page rotation', async ({ page }) => {
  await openFixture(page, '03-rotated-pages.pdf');
  const sizes = [];
  for (let i = 1; i <= 4; i++) sizes.push(await page.getByTestId(`page-${i}`).boundingBox());
  // 0 and 180 degrees: portrait. 90 and 270 degrees: landscape.
  expect(sizes[0]!.height).toBeGreaterThan(sizes[0]!.width);
  expect(sizes[1]!.width).toBeGreaterThan(sizes[1]!.height);
  expect(sizes[2]!.height).toBeGreaterThan(sizes[2]!.width);
  expect(sizes[3]!.width).toBeGreaterThan(sizes[3]!.height);
});

test('zoom changes page size proportionally and fit resets it', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  const before = (await page.getByTestId('page-1').boundingBox())!;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByTestId('zoom-level')).toHaveText('125%');
  const after = (await page.getByTestId('page-1').boundingBox())!;
  expect(after.width / before.width).toBeCloseTo(1.25, 2);
  await expectPageRendered(page, 1);
  await page.getByTestId('zoom-level').click();
  await expect(page.getByTestId('zoom-level')).toHaveText('100%');
});

test('pages resize with the window', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openFixture(page, '01-one-page-text.pdf');
  const wide = (await page.getByTestId('page-1').boundingBox())!;
  await page.setViewportSize({ width: 600, height: 900 });
  await expect.poll(async () => (await page.getByTestId('page-1').boundingBox())!.width).toBeLessThan(wide.width);
});

test('mixed page sizes all render', async ({ page }) => {
  await openFixture(page, '04-mixed-page-sizes.pdf');
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 4');
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expectPageRendered(page, 4);
});

test.describe('errors are clear', () => {
  for (const [file, message] of [
    ['14-not-a-pdf.pdf', "This doesn't look like a PDF"],
    ['15-corrupt.pdf', "This PDF can't be read"],
    ['16-empty.pdf', 'This file is empty'],
    ['13-too-many-pages-101.pdf', 'Too many pages'],
  ] as const) {
    test(file, async ({ page }) => {
      await openFixture(page, file);
      await expect(page.getByRole('alert')).toContainText(message);
    });
  }
});

test('password-protected PDF: wrong then right password', async ({ page }) => {
  await openFixture(page, '11-password-protected.pdf');
  await expect(page.getByText('This PDF is password-protected')).toBeVisible();
  await page.getByRole('textbox', { name: 'Password' }).fill('wrong');
  await page.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('That password is incorrect')).toBeVisible();
  await page.getByRole('textbox', { name: 'Password' }).fill(FIXTURE_PASSWORD);
  await page.getByRole('button', { name: 'Open' }).click();
  await expectPageRendered(page, 1);
});

test('closing returns to the start screen', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
});
