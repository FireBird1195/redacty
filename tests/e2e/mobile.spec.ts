import { expect, test } from '@playwright/test';
import { expectPageRendered, openFixture } from './helpers.ts';

test('on a phone, pages fit the screen width and navigation works', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  const box = (await (await expectPageRendered(page, 1)).boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.width).toBeGreaterThan(viewport.width * 0.8);
  await page.getByRole('button', { name: 'Next page' }).tap();
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 2 of 5');
});

test('no horizontal scrolling on the start screen', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
