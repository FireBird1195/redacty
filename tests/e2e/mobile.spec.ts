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

test('drawing a box with a finger (real touch events)', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  // Touch devices start in scroll mode; the user turns drawing on.
  const toggle = page.getByRole('button', { name: 'Draw boxes' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.tap();
  await expect(page.getByRole('button', { name: 'Drawing boxes' })).toHaveAttribute('aria-pressed', 'true');

  const b = (await page.getByTestId('redaction-layer-1').boundingBox())!;
  const at = (fx: number, fy: number) => ({ x: b.x + fx * b.width, y: b.y + fy * b.height });
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await touch('touchStart', at(0.2, 0.2));
  await touch('touchMove', at(0.4, 0.25));
  await touch('touchMove', at(0.6, 0.3));
  await touch('touchEnd');

  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  const rect = await page.getByTestId('redaction-box').getAttribute('data-rect');
  const [x, y, w, h] = rect!.split(',').map(Number);
  expect(x).toBeCloseTo(0.2, 2);
  expect(y).toBeCloseTo(0.2, 2);
  expect(w).toBeCloseTo(0.4, 2);
  expect(h).toBeCloseTo(0.1, 2);
});

test('in scroll mode a finger drag scrolls instead of drawing', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  const scroller = page.getByTestId('page-scroller');
  const before = await scroller.evaluate((e) => e.scrollTop);
  const b = (await page.getByTestId('redaction-layer-1').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = b.x + b.width / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: b.y + 400 }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: b.y + 400 - i * 30 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(before);
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});

test('suggestions open as a bottom sheet on phones', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const toggle = page.getByRole('button', { name: /Suggestions \(6\)/ });
  await expect(toggle).toBeVisible();
  await toggle.tap();
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Redact all 6' }).tap();
  await expect(page.getByTestId('box-count')).toHaveText('6 boxes');
});
