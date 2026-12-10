/**
 * Rotation correctness, checked against what PDF.js actually draws.
 *
 * Fixture 03 has a red bar near the top-left of each page *as stored*,
 * at PDF x 40..160, y (842-80)..(842-72). Each page then has a different
 * /Rotate. If our rotation maths agrees with PDF.js, the point where our
 * maths says the bar is displayed must be red on the rendered canvas.
 */
import { expect, test } from '@playwright/test';
import { drawBox, expectPageRendered, openFixture, storedRects } from './helpers.ts';

const W = 595.28;
const H = 841.89;
// Bar centre in stored (unrotated) page fractions, origin top-left.
const u = 100 / W;
const v = 76 / H;

// Independent restatement of clockwise rotation (deliberately not imported
// from the app, so a bug in the app's maths can't hide itself).
const displayedCentre: Record<number, { x: number; y: number }> = {
  1: { x: u, y: v }, // 0 degrees
  2: { x: 1 - v, y: u }, // 90
  3: { x: 1 - u, y: 1 - v }, // 180
  4: { x: v, y: 1 - u }, // 270
};

for (const pageNumber of [1, 2, 3, 4]) {
  test(`page ${pageNumber}: our rotation maths matches PDF.js rendering`, async ({ page }) => {
    await openFixture(page, '03-rotated-pages.pdf');
    await page.getByTestId(`page-${pageNumber}`).scrollIntoViewIfNeeded();
    const el = await expectPageRendered(page, pageNumber);
    const { x, y } = displayedCentre[pageNumber];
    const [r, g, b] = await el.locator('canvas').evaluate(
      (c: HTMLCanvasElement, at) => Array.from(c.getContext('2d')!.getImageData(Math.round(at.x * c.width), Math.round(at.y * c.height), 1, 1).data),
      { x, y },
    );
    expect(r, 'red channel').toBeGreaterThan(150);
    expect(g, 'green channel').toBeLessThan(80);
    expect(b, 'blue channel').toBeLessThan(80);
  });
}

test('a box drawn on a 90 degree page is stored in unrotated coordinates', async ({ page }) => {
  await openFixture(page, '03-rotated-pages.pdf');
  await page.getByTestId('page-2').scrollIntoViewIfNeeded();
  await expectPageRendered(page, 2);
  // Displayed: x 0.1..0.5, y 0.1..0.2  ->  stored: x 0.1..0.2, y 0.5..0.9
  await drawBox(page, 2, { x: 0.1, y: 0.1 }, { x: 0.5, y: 0.2 });
  const [s] = await storedRects(page);
  expect(s.x).toBeCloseTo(0.1, 2);
  expect(s.y).toBeCloseTo(0.5, 2);
  expect(s.width).toBeCloseTo(0.1, 2);
  expect(s.height).toBeCloseTo(0.4, 2);
});

test('a box over the red bar on every rotated page covers red pixels', async ({ page }) => {
  // Draw a box around where each bar appears, then confirm the stored rects
  // all describe the SAME region of the unrotated page.
  await openFixture(page, '03-rotated-pages.pdf');
  for (const n of [1, 2, 3, 4]) {
    await page.getByTestId(`page-${n}`).scrollIntoViewIfNeeded();
    await expectPageRendered(page, n);
    const c = displayedCentre[n];
    await drawBox(page, n, { x: c.x - 0.02, y: c.y - 0.02 }, { x: c.x + 0.02, y: c.y + 0.02 });
  }
  const rects = await storedRects(page);
  expect(rects).toHaveLength(4);
  for (const r of rects) {
    expect(r.x + r.width / 2).toBeCloseTo(u, 2);
    expect(r.y + r.height / 2).toBeCloseTo(v, 2);
  }
});
