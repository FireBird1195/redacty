import { describe, expect, it } from 'vitest';
import { estimateSkew, unrotatePoint } from '../../src/ocr/deskew';

/** A white page with dashed "lines of text" tilted by `deg`. */
function page(deg: number, w = 800, h = 1000): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  const t = (deg * Math.PI) / 180;
  for (let line = 0; line < 25; line++) {
    const y0 = 120 + line * 30;
    for (let x = 80; x < 720; x++) {
      if (x % 11 > 7) continue; // gaps between "letters"
      for (let thick = 0; thick < 7; thick++) {
        const y = Math.round(y0 + thick + (x - w / 2) * Math.tan(t));
        if (y < 0 || y >= h) continue;
        const i = (y * w + x) * 4;
        px[i] = px[i + 1] = px[i + 2] = 20;
      }
    }
  }
  return px;
}

describe('straightening tilted scans', () => {
  it('finds the tilt of the lines of text', () => {
    for (const deg of [4, -3, 7.5, -9]) expect(Math.abs(estimateSkew(page(deg), 800, 1000) - deg)).toBeLessThanOrEqual(0.3);
  });

  it('leaves a straight page alone, and a blank one', () => {
    expect(estimateSkew(page(0), 800, 1000)).toBe(0);
    expect(estimateSkew(page(0.2), 800, 1000)).toBe(0);
    expect(estimateSkew(new Uint8ClampedArray(800 * 1000 * 4).fill(255), 800, 1000)).toBe(0);
  });

  it('maps points of the straightened image back to the original', () => {
    // A point 100 px right of the middle, on a line tilted 5°, sits 100·tan5° lower in the original.
    const [x, y] = unrotatePoint(500, 400, 400, 400, 5);
    expect(x).toBeCloseTo(400 + 100 * Math.cos((5 * Math.PI) / 180), 6);
    expect(y).toBeCloseTo(400 + 100 * Math.sin((5 * Math.PI) / 180), 6);
  });
});
