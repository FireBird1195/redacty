import type { PDFDocumentProxy } from './pdfjs';

/**
 * One piece of text as PDF.js reports it, with its box in PDF points.
 *
 * Mental model: a PDF doesn't store "lines" or "words". It stores
 * instructions like "draw 'ABCPT' at (85, 700) in Helvetica 12". PDF.js
 * gives us those pieces back (often whole lines, sometimes single letters).
 * We rebuild readable text from them in detect/normalize.ts.
 */
export interface TextRun {
  str: string;
  /** Box in PDF user space (origin bottom-left, y up), in points. */
  box: { left: number; bottom: number; right: number; top: number };
  /** Approximate font size in points. */
  size: number;
  hasEOL: boolean;
  /** OCR words are always separate words, however close their boxes are. */
  isWord?: boolean;
}

/**
 * Box of a text item from its transform matrix [a, b, c, d, e, f].
 * (e, f) is where the text starts on its baseline; (a, b) points along the
 * text direction, so rotated text is handled too. We extend the box a little
 * below the baseline (letters like g, p, y hang down) and keep its full height
 * above, because a box that is too small would leave parts of letters visible.
 */
export function textItemBox(transform: number[], width: number, height: number) {
  const [a, b, c, d, e, f] = transform;
  const size = Math.hypot(c, d) || Math.hypot(a, b) || height || 1;
  const len = Math.hypot(a, b) || 1;
  const ux = a / len;
  const uy = b / len; // along the text
  const vx = -uy;
  const vy = ux; // perpendicular, "up" from the baseline
  const h = height > 0 ? height : size;
  const below = 0.25 * h;
  const above = 1.0 * h;
  const corners = [
    [e - vx * below, f - vy * below],
    [e + ux * width - vx * below, f + uy * width - vy * below],
    [e + vx * above, f + vy * above],
    [e + ux * width + vx * above, f + uy * width + vy * above],
  ];
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  return {
    box: { left: Math.min(...xs), bottom: Math.min(...ys), right: Math.max(...xs), top: Math.max(...ys) },
    size,
  };
}

export async function extractPageText(
  doc: PDFDocumentProxy,
  pageIndex: number,
): Promise<{ runs: TextRun[]; view: [number, number, number, number] }> {
  const page = await doc.getPage(pageIndex + 1);
  try {
    const content = await page.getTextContent();
    const runs: TextRun[] = [];
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const { box, size } = textItemBox(item.transform as number[], item.width, item.height);
      runs.push({ str: item.str, box, size, hasEOL: item.hasEOL });
    }
    return { runs, view: page.view as [number, number, number, number] };
  } finally {
    page.cleanup();
  }
}
