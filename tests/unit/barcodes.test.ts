import { describe, expect, it } from 'vitest';
import { cornersToRect, describeFormat, previewContent } from '../../src/detect/barcodes';
import { imageCandidates } from '../../src/detect/imageCandidates';
import type { DetectionCandidate } from '../../src/types/detection';

describe('cornersToRect', () => {
  const square = [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 100, y: 200 },
    { x: 200, y: 200 },
  ];

  it('pads the code on every side and converts to fractions', () => {
    const r = cornersToRect(square, 1000, 1000, 0);
    // pad = 100 * 0.08 + 4 = 12 px
    expect(r.x).toBeCloseTo(0.088);
    expect(r.y).toBeCloseTo(0.088);
    expect(r.width).toBeCloseTo(0.124);
    expect(r.height).toBeCloseTo(0.124);
  });

  it('covers a tilted code by its bounding box', () => {
    const tilted = [
      { x: 150, y: 80 },
      { x: 220, y: 150 },
      { x: 80, y: 150 },
      { x: 150, y: 220 },
    ];
    const r = cornersToRect(tilted, 1000, 1000, 0);
    expect(r.x).toBeLessThan(0.08);
    expect(r.x + r.width).toBeGreaterThan(0.22);
  });

  it('maps a code on a 90 degree page back to stored coordinates', () => {
    // Displayed top-left corner of a page shown turned clockwise is the stored bottom-left.
    const r = cornersToRect(square, 1000, 1000, 90);
    expect(r.x).toBeCloseTo(0.088);
    expect(r.y).toBeCloseTo(1 - 0.088 - 0.124);
  });

  it('never goes outside the page', () => {
    const r = cornersToRect([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 0, y: 50 }, { x: 50, y: 50 }], 100, 100, 0);
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
  });
});

describe('labels', () => {
  it('names QR codes, other 2D codes and linear barcodes', () => {
    expect(describeFormat('QRCode')).toBe('QR code');
    expect(describeFormat('DataMatrix')).toBe('2D code (DataMatrix)');
    expect(describeFormat('Code128')).toBe('Barcode (Code128)');
  });
  it('shortens long content for the preview', () => {
    expect(previewContent('a'.repeat(60))).toHaveLength(41);
    expect(previewContent('  two\nlines ')).toBe('two lines');
  });
});

describe('imageCandidates', () => {
  const photo = { x: 0.1, y: 0.5, width: 0.4, height: 0.2 };
  const qrImage = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
  const background = { x: 0, y: 0, width: 1, height: 1 };

  it('suggests photos on text pages', () => {
    const out = imageCandidates(['has-text'], [[photo]], []);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ category: 'image', page: 0, rects: [photo] });
  });

  it('skips full-page backgrounds and scanned pages', () => {
    expect(imageCandidates(['has-text'], [[background]], [])).toHaveLength(0);
    expect(imageCandidates(['no-text'], [[photo]], [])).toHaveLength(0);
  });

  it('skips an image that is a QR code already suggested', () => {
    const qr: DetectionCandidate = {
      id: 'b',
      page: 0,
      category: 'barcode',
      matchedText: 'QR code',
      rects: [{ x: 0.09, y: 0.09, width: 0.22, height: 0.22 }],
      validation: 'format-and-checksum',
    };
    const out = imageCandidates(['has-text'], [[qrImage, photo]], [qr]);
    expect(out.map((c) => c.rects[0])).toEqual([photo]);
  });
});
