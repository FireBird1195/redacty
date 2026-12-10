import { expect, test } from '@playwright/test';
import { scan } from './a11y-scan.ts';
import { expectPageRendered, fixturePath, openFixture } from './helpers.ts';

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
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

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

test('findings open as a bottom sheet on phones', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const toggle = page.getByRole('button', { name: /^Review 7 left/ });
  await expect(toggle).toBeVisible();
  await toggle.tap();
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Redact all 7' }).tap();
  await expect(page.getByTestId('box-count')).toHaveText('7 boxes');
});

test('on a phone, Share hands the redacted PDF to the phone share menu', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shared: { name: string; type: string; size: number; head: string }[] };
    w.shared = [];
    navigator.canShare = () => true;
    navigator.share = async (data?: ShareData) => {
      for (const f of data?.files ?? []) {
        const head = new TextDecoder().decode((await f.arrayBuffer()).slice(0, 5));
        w.shared.push({ name: f.name, type: f.type, size: f.size, head });
      }
    };
  });
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: /^Review/ }).tap();
  await page.getByRole('button', { name: 'Redact all 7' }).tap();
  await page.getByRole('button', { name: 'Done', exact: true }).tap();
  await page.getByRole('button', { name: 'Export redacted PDF' }).tap();
  await page.getByRole('button', { name: 'Create redacted PDF' }).tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });

  await page.getByTestId('share-menu').tap();
  await expect(page.getByTestId('share').getByRole('status')).toContainText('Only the redacted copy went out');
  const shared = await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  expect(shared).toEqual([expect.objectContaining({ name: 'redacted-document.pdf', type: 'application/pdf', head: '%PDF-' })]);
});

test('on a phone, a first scan opened offline says why it can’t be read, and boxing still works', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles(fixturePath('07-scanned-image-only.pdf'));
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: /^Review/ }).tap();
  await expect(page.getByTestId('suggestions-panel').getByRole('alert').filter({ hasText: 'seem to be offline' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Done', exact: true }).tap();
  // Manual boxing doesn't need the reader: black out the page and export.
  await page.getByRole('button', { name: 'Black out page 1' }).tap();
  await page.getByRole('button', { name: 'Export redacted PDF' }).tap();
  await page.getByRole('button', { name: 'Create redacted PDF' }).tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await context.setOffline(false);
});

test('on a phone, the start screen, editor and review sheet pass the accessibility scan (incl. touch target size)', async ({ page }) => {
  await page.goto('/');
  await scan(page, 'The phone start screen');
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await scan(page, 'The phone editor');
  await page.getByRole('button', { name: /^Review 7 left/ }).tap();
  await expect(page.getByTestId('suggestions-panel')).toBeVisible();
  await scan(page, 'The phone review sheet');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).tap();
});
