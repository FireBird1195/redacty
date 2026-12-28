import { describe, expect, it } from 'vitest';
import { pageWidth, photoAcross } from '../../src/ui/components/pageRoom';

const a4 = { width: 595, height: 842 };

describe('how wide a page is on the desk', () => {
  it('gives A4, Letter and sideways pages the whole column', () => {
    expect(pageWidth(a4, 816)).toBe(816);
    expect(pageWidth({ width: 612, height: 792 }, 816)).toBe(816);
    expect(pageWidth({ width: 842, height: 595 }, 816)).toBe(816);
  });
  it('makes a taller page narrower, so it is no taller than A4', () => {
    const width = pageWidth({ width: 400, height: 1000 }, 816 * 1.2);
    expect(width).toBeLessThan(816);
    expect((width * 1000) / 400).toBeCloseTo(816 * 1.2 * 1.42);
  });
  it('keeps a very long screenshot as wide as a phone', () => expect(pageWidth({ width: 1080, height: 9000 }, 816)).toBe(360));
  it('enlarges a small photo only a little', () => {
    expect(pageWidth({ width: 842, height: 526 }, 816, 320)).toBe(480);
    expect(pageWidth({ width: 842, height: 526 }, 816, 1600)).toBe(816);
  });
  it('fills the width on phones, whatever the page', () => {
    expect(pageWidth({ width: 1080, height: 9000 }, 358)).toBe(358);
    expect(pageWidth({ width: 842, height: 526 }, 358, 100)).toBe(358);
  });
  it('counts the pixels across a turned photo', () => {
    expect(photoAcross({ width: 320, height: 200 }, 0)).toBe(320);
    expect(photoAcross({ width: 320, height: 200 }, 90)).toBe(200);
    expect(photoAcross({ width: 320, height: 200 }, 180)).toBe(320);
    expect(photoAcross(undefined, 90)).toBeUndefined();
  });
});
