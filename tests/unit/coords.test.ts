import { describe, expect, it } from 'vitest';
import {
  clampRect,
  clientToDisplayed,
  pdfRectToNormalized,
  rectFromPoints,
  toCanvasPixels,
  toDisplayedPoint,
  toDisplayedRect,
  toUnrotatedPoint,
  toUnrotatedRect,
} from '../../src/geometry/coords';
import type { PageInfo, Rotation } from '../../src/types/pdf';

const ROTATIONS: Rotation[] = [0, 90, 180, 270];

function close<T extends object>(a: T, b: T) {
  for (const k of Object.keys(b) as (keyof T)[]) expect(a[k] as number).toBeCloseTo(b[k] as number, 9);
}

describe('rotation: where the stored top-left corner is displayed', () => {
  // Clockwise rotation moves the top-left corner around the page.
  it.each([
    [0, { x: 0, y: 0 }],
    [90, { x: 1, y: 0 }],
    [180, { x: 1, y: 1 }],
    [270, { x: 0, y: 1 }],
  ] as const)('%i degrees', (rotation, expected) => {
    close(toDisplayedPoint({ x: 0, y: 0 }, rotation), expected);
  });
});

describe('displayed <-> unrotated are exact inverses', () => {
  const samples = [
    { x: 0.1, y: 0.2 },
    { x: 0.9, y: 0.05 },
    { x: 0.5, y: 0.5 },
    { x: 0, y: 1 },
  ];
  for (const r of ROTATIONS) {
    it(`points at ${r} degrees`, () => {
      for (const p of samples) close(toUnrotatedPoint(toDisplayedPoint(p, r), r), p);
    });
    it(`rects at ${r} degrees`, () => {
      const rect = { x: 0.1, y: 0.2, width: 0.3, height: 0.05 };
      close(toUnrotatedRect(toDisplayedRect(rect, r), r), rect);
    });
  }
});

describe('rect sizes swap for sideways pages', () => {
  it('a wide box on a 90 degree page is stored tall', () => {
    const displayed = { x: 0.1, y: 0.1, width: 0.5, height: 0.1 };
    const stored = toUnrotatedRect(displayed, 90);
    expect(stored.width).toBeCloseTo(0.1);
    expect(stored.height).toBeCloseTo(0.5);
  });
});

describe('building and clamping rects', () => {
  it('works whichever direction the user drags', () => {
    close(rectFromPoints({ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.1 }), { x: 0.2, y: 0.1, width: 0.6, height: 0.8 });
  });
  it('clips boxes that extend off the page', () => {
    close(clampRect({ x: -0.1, y: 0.9, width: 0.3, height: 0.3 }), { x: 0, y: 0.9, width: 0.2, height: 0.1 });
  });
});

describe('screen pointer -> page fraction', () => {
  const pageOnScreen = { left: 100, top: 50, width: 400, height: 600 };
  it('is independent of zoom and scroll because it uses the element box', () => {
    close(clientToDisplayed(300, 350, pageOnScreen), { x: 0.5, y: 0.5 });
    // Same page zoomed to 2x and scrolled: the middle is still 0.5, 0.5.
    close(clientToDisplayed(-100 + 400, -300 + 600, { left: -100, top: -300, width: 800, height: 1200 }), { x: 0.5, y: 0.5 });
  });
});

describe('PDF points -> stored rect', () => {
  it('flips the y axis (PDF origin is bottom-left)', () => {
    // A4, a 100x20 pt box whose bottom-left corner is at (50, 700).
    const r = pdfRectToNormalized({ left: 50, bottom: 700, right: 150, top: 720 }, [0, 0, 595, 842]);
    close(r, { x: 50 / 595, y: (842 - 720) / 842, width: 100 / 595, height: 20 / 842 });
  });
  it('handles a visible area that does not start at 0,0', () => {
    const r = pdfRectToNormalized({ left: 36, bottom: 36, right: 136, top: 136 }, [36, 36, 636, 836]);
    close(r, { x: 0, y: 700 / 800, width: 100 / 600, height: 100 / 800 });
  });
});

describe('stored rect -> export canvas pixels', () => {
  const a4 = (rotation: Rotation): PageInfo => ({ index: 0, widthPt: 600, heightPt: 800, rotation });
  const stored = { x: 0.1, y: 0.25, width: 0.5, height: 0.1 };
  it('unrotated page at 2x', () => close(toCanvasPixels(stored, a4(0), 2), { x: 120, y: 400, width: 600, height: 160 }));
  it('90 degree page: canvas is landscape and the box turns with it', () => {
    // Displayed canvas is 1600 x 1200. Stored box (x .1-.6, y .25-.35) -> displayed x .65-.75, y .1-.6.
    close(toCanvasPixels(stored, a4(90), 2), { x: 0.65 * 1600, y: 0.1 * 1200, width: 0.1 * 1600, height: 0.5 * 1200 });
  });
  it('the same stored box gives proportional pixels at any export scale', () => {
    const a = toCanvasPixels(stored, a4(270), 1);
    const b = toCanvasPixels(stored, a4(270), 4.1667);
    for (const k of ['x', 'y', 'width', 'height'] as const) expect(b[k] / a[k]).toBeCloseTo(4.1667, 6);
  });
});

import { adjustRect } from '../../src/geometry/adjust';

describe('adjustRect (move and resize)', () => {
  const r = { x: 0.2, y: 0.2, width: 0.3, height: 0.1 };
  it('moves without changing size and stays on the page', () => {
    expect(adjustRect(r, 'move', 0.1, 0.1)).toEqual({ x: 0.30000000000000004, y: 0.30000000000000004, width: 0.3, height: 0.1 });
    const far = adjustRect(r, 'move', 5, 5);
    expect(far.x + far.width).toBeCloseTo(1);
    expect(far.y + far.height).toBeCloseTo(1);
  });
  it('resizes from a corner and never turns inside out', () => {
    const big = adjustRect(r, 'se', 0.1, 0.1);
    expect(big.width).toBeCloseTo(0.4);
    expect(big.height).toBeCloseTo(0.2);
    const flipped = adjustRect(r, 'nw', 1, 1);
    expect(flipped.width).toBeGreaterThan(0);
    expect(flipped.height).toBeGreaterThan(0);
    expect(flipped.x + flipped.width).toBeCloseTo(0.5);
  });
  it('clamps resizing to the page edge', () => {
    const out = adjustRect(r, 'nw', -1, -1);
    expect(out.x).toBe(0);
    expect(out.y).toBe(0);
  });
});
