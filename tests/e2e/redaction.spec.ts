import { expect, test } from '@playwright/test';
import {
  boxRelativeToPage,
  drawBox,
  expectPageRendered,
  openFixture,
  storedRects,
} from './helpers.ts';

const TOL = 0.004; // 0.4% of the page: well under one CSS pixel at normal sizes

function expectRectClose(a: { x: number; y: number; width: number; height: number }, b: typeof a, tol = TOL) {
  for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(a[k] - b[k]), k).toBeLessThan(tol);
}

test.beforeEach(async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
});

test('drawing a box with the mouse stores page fractions', async ({ page }) => {
  await drawBox(page, 1, { x: 0.2, y: 0.1 }, { x: 0.6, y: 0.15 });
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  expectRectClose((await storedRects(page))[0], { x: 0.2, y: 0.1, width: 0.4, height: 0.05 });
});

test('dragging up and to the left also works', async ({ page }) => {
  await drawBox(page, 1, { x: 0.6, y: 0.3 }, { x: 0.2, y: 0.2 });
  expectRectClose((await storedRects(page))[0], { x: 0.2, y: 0.2, width: 0.4, height: 0.1 });
});

test('a tiny accidental drag does not create a box', async ({ page }) => {
  await drawBox(page, 1, { x: 0.5, y: 0.5 }, { x: 0.501, y: 0.501 });
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});

test('boxes stay on the same spot of the page at every zoom level', async ({ page }) => {
  await drawBox(page, 1, { x: 0.25, y: 0.12 }, { x: 0.7, y: 0.18 });
  const at100 = await boxRelativeToPage(page, 1);
  for (const button of ['Zoom in', 'Zoom in', 'Zoom in', 'Zoom out', 'Zoom out', 'Zoom out', 'Zoom out', 'Zoom out']) {
    await page.getByRole('button', { name: button }).click();
    expectRectClose(await boxRelativeToPage(page, 1), at100);
  }
  // Stored geometry never changes with zoom.
  expectRectClose((await storedRects(page))[0], { x: 0.25, y: 0.12, width: 0.45, height: 0.06 });
});

test('boxes stay aligned when the window is resized', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await drawBox(page, 1, { x: 0.3, y: 0.3 }, { x: 0.5, y: 0.35 });
  const wide = await boxRelativeToPage(page, 1);
  await page.setViewportSize({ width: 520, height: 900 });
  await expect.poll(async () => (await page.getByTestId('redaction-layer-1').boundingBox())!.width).toBeLessThan(500);
  expectRectClose(await boxRelativeToPage(page, 1), wide);
});

test('undo, redo, clear page and clear all', async ({ page }) => {
  await drawBox(page, 1, { x: 0.1, y: 0.1 }, { x: 0.3, y: 0.15 });
  await drawBox(page, 1, { x: 0.1, y: 0.3 }, { x: 0.3, y: 0.35 });
  await expect(page.getByTestId('box-count')).toHaveText('2 boxes');

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('2 boxes');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.getByTestId('box-count')).toHaveText('2 boxes');

  // A box on page 2, then clear page 1 only.
  await page.getByRole('button', { name: 'Next page' }).click();
  await expectPageRendered(page, 2);
  await drawBox(page, 2, { x: 0.1, y: 0.1 }, { x: 0.3, y: 0.15 });
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 5');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByRole('button', { name: 'Clear page' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await expect(page.getByTestId('redaction-layer-2').getByTestId('redaction-box')).toHaveCount(1);

  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByRole('button', { name: 'Clear all' }).click();
  // Clearing everything asks first; "Keep working" changes nothing.
  await page.getByRole('button', { name: 'Keep working' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.getByRole('button', { name: 'Remove all boxes' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
});

test('select a box and delete it with the button or the keyboard', async ({ page }) => {
  await drawBox(page, 1, { x: 0.1, y: 0.1 }, { x: 0.3, y: 0.15 });
  await drawBox(page, 1, { x: 0.1, y: 0.3 }, { x: 0.3, y: 0.35 });
  await page.getByRole('button', { name: 'Redaction box 1 on page 1' }).click();
  await page.getByRole('button', { name: 'Delete redaction box 1' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');

  await page.getByRole('button', { name: 'Redaction box 1 on page 1' }).click();
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});

test('with drawing off, dragging does not create boxes', async ({ page }) => {
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Draw boxes' })).toHaveAttribute('aria-pressed', 'false');
  await drawBox(page, 1, { x: 0.2, y: 0.2 }, { x: 0.5, y: 0.3 });
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});
