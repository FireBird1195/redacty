import { describe, expect, it } from 'vitest';
import { canvasPixelRatio, displayedSizePt, fitWidthScale } from '../../src/geometry/viewport';
import type { PageInfo } from '../../src/types/pdf';

const a4 = (rotation: PageInfo['rotation'] = 0): PageInfo => ({ index: 0, widthPt: 595, heightPt: 842, rotation });

describe('displayed page size', () => {
  it('keeps portrait for 0 and 180 degrees', () => {
    expect(displayedSizePt(a4(0))).toEqual({ width: 595, height: 842 });
    expect(displayedSizePt(a4(180))).toEqual({ width: 595, height: 842 });
  });
  it('swaps width and height for 90 and 270 degrees', () => {
    expect(displayedSizePt(a4(90))).toEqual({ width: 842, height: 595 });
    expect(displayedSizePt(a4(270))).toEqual({ width: 842, height: 595 });
  });
});

describe('fit to width', () => {
  it('fills the available width', () => expect(fitWidthScale(a4(), 595 * 2)).toBeCloseTo(2));
  it('uses the rotated width for sideways pages', () => expect(fitWidthScale(a4(90), 842)).toBeCloseTo(1));
  it('never returns zero or NaN for a hidden container', () => expect(fitWidthScale(a4(), 0)).toBe(1));
});

describe('canvas pixel ratio (memory guard)', () => {
  it('uses the device pixel ratio when the canvas is small enough', () =>
    expect(canvasPixelRatio(800, 1100, 2, 8_000_000)).toBe(2));
  it('reduces density so the canvas stays under the pixel budget', () => {
    const ratio = canvasPixelRatio(3000, 4000, 3, 8_000_000);
    expect(3000 * ratio * 4000 * ratio).toBeLessThanOrEqual(8_000_000 + 1);
    expect(ratio).toBeLessThan(3);
  });
  it('treats missing devicePixelRatio as 1', () => expect(canvasPixelRatio(100, 100, 0, 8_000_000)).toBe(1));
});
