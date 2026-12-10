import { clampRect, pdfRectToNormalized } from '../geometry/coords';
import type { NormalizedRect } from '../types/redaction';
import { pdfjs, type PDFDocumentProxy } from './pdfjs';

type Matrix = [number, number, number, number, number, number];

function multiply(m: Matrix, n: Matrix): Matrix {
  // Result = n then m (PDF matrices compose as row vectors: m' = n * m).
  return [
    n[0] * m[0] + n[1] * m[2],
    n[0] * m[1] + n[1] * m[3],
    n[2] * m[0] + n[3] * m[2],
    n[2] * m[1] + n[3] * m[3],
    n[4] * m[0] + n[5] * m[2] + m[4],
    n[4] * m[1] + n[5] * m[3] + m[5],
  ];
}

/** Ignore tiny images (icons, bullets): smaller than this share of the page. */
const MIN_AREA = 0.02;

/**
 * Finds where images are drawn on a page (photos, scanned cards, QR codes).
 *
 * Why: text inside an image is just pixels, so text-based detection can't see
 * it. A page can have real text AND an embedded photo of an ID card, like an
 * e-PAN. We locate the images so we can warn the user and offer OCR on them.
 *
 * How: PDF.js gives us the page's drawing operations. We follow the
 * "current transformation matrix" (where and how big the next thing is drawn)
 * through save/restore/transform operations; every image is drawn into a 1x1
 * unit square stretched by that matrix, so its corners tell us its position.
 */
export async function findImageRegions(doc: PDFDocumentProxy, pageIndex: number): Promise<NormalizedRect[]> {
  const page = await doc.getPage(pageIndex + 1);
  try {
    const ops = await page.getOperatorList();
    const OPS = pdfjs.OPS;
    const imageOps = new Set([
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageMaskXObject,
      OPS.paintImageXObjectRepeat,
      OPS.paintSolidColorImageMask,
    ]);
    const view = page.view as [number, number, number, number];
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: Matrix[] = [];
    const rects: NormalizedRect[] = [];

    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i] as unknown[];
      if (fn === OPS.save) stack.push(ctm);
      else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.transform) ctm = multiply(ctm, args as Matrix);
      else if (fn === OPS.paintFormXObjectBegin) {
        stack.push(ctm);
        const m = args?.[0];
        if (Array.isArray(m) && m.length === 6) ctm = multiply(ctm, m as Matrix);
      } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
      else if (imageOps.has(fn)) {
        const corners = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].map(([x, y]) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]]);
        const xs = corners.map((c) => c[0]);
        const ys = corners.map((c) => c[1]);
        const r = clampRect(
          pdfRectToNormalized({ left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }, view),
        );
        if (r.width * r.height >= MIN_AREA) rects.push(r);
      }
    }
    return rects;
  } finally {
    page.cleanup();
  }
}
