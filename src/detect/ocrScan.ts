import { toUnrotatedRect, toDisplayedRect } from '../geometry/coords';
import { recognizeWords, type OcrWord } from '../ocr/ocr';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { TextRun } from '../pdf/text';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';
import { detectOnPage } from './match';
import { prepareForOcr } from '../ocr/prepare';

/** OCR works best around 300 DPI; we cap the image size to protect memory. */
const OCR_DPI = 300;
const OCR_MAX_SIDE = 4000;
/**
 * Phones get a smaller cap. A 4000-pixel page is about 60 MB of pixels, and
 * with the copies OCR makes, a phone browser can run out of memory and reload
 * the tab (which looks like being thrown back to the start).
 */
const OCR_MAX_SIDE_LOW_MEMORY = 2600;

function maxSide(): number {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return phone || (memory !== undefined && memory <= 4) ? OCR_MAX_SIDE_LOW_MEMORY : OCR_MAX_SIDE;
}

/**
 * Converts OCR words (pixel boxes in an image of the displayed page) into the
 * same TextRun shape that PDF text uses, so the SAME detection rules run on
 * both. We pretend the image is a "page" with y pointing up, which is what
 * the rules' coordinate helper expects.
 */
export function wordsToRuns(words: OcrWord[], imageHeight: number, offsetX = 0, offsetY = 0): TextRun[] {
  return words.map((w) => ({
    str: w.text,
    box: { left: w.x0 + offsetX, right: w.x1 + offsetX, bottom: imageHeight - (w.y1 + offsetY), top: imageHeight - (w.y0 + offsetY) },
    size: Math.max(1, w.y1 - w.y0),
    hasEOL: w.endOfLine,
    isWord: true,
  }));
}

export interface OcrTarget {
  page: PageInfo;
  /** Areas to read, in stored page fractions. Undefined = the whole page. */
  regions?: NormalizedRect[];
}

/**
 * Renders each target page, reads it with OCR (whole page, or just its image
 * areas), and runs the normal detection rules on the result.
 */
export async function ocrDetect(
  doc: PDFDocumentProxy,
  targets: OcrTarget[],
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void; deep?: boolean } = {},
): Promise<DetectionCandidate[]> {
  const out: DetectionCandidate[] = [];
  for (let t = 0; t < targets.length; t++) {
    if (opts.signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
    opts.onProgress?.(t, targets.length);
    const { page, regions } = targets[t];
    const sideways = page.rotation === 90 || page.rotation === 270;
    const [wPt, hPt] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
    const scale = Math.min(OCR_DPI / 72, maxSide() / Math.max(wPt, hPt));

    const pdfPage = await doc.getPage(page.index + 1);
    const canvas = document.createElement('canvas');
    try {
      const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS }).promise;

      const W = canvas.width;
      const H = canvas.height;
      const areas = (regions ?? [{ x: 0, y: 0, width: 1, height: 1 }]).map((r) => toDisplayedRect(r, page.rotation));
      const runs: TextRun[] = [];
      for (const a of areas) {
        if (opts.signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
        const sx = Math.max(0, Math.floor(a.x * W));
        const sy = Math.max(0, Math.floor(a.y * H));
        const sw = Math.min(W - sx, Math.ceil(a.width * W));
        const sh = Math.min(H - sy, Math.ceil(a.height * H));
        if (sw < 20 || sh < 20) continue;
        // The whole page is read as it is; only smaller areas are copied out.
        const whole = sx === 0 && sy === 0 && sw === W && sh === H;
        const crop = whole ? canvas : document.createElement('canvas');
        if (!whole) {
          crop.width = sw;
          crop.height = sh;
          crop.getContext('2d')!.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        }
        const prepared = prepareForOcr(crop);
        try {
          const raw = await recognizeWords(prepared.canvas, { sparse: opts.deep });
          // Back to the crop's own pixels if it was enlarged.
          const k = prepared.scale;
          const words = raw.map((w) => ({ ...w, x0: w.x0 / k, x1: w.x1 / k, y0: w.y0 / k, y1: w.y1 / k }));
          runs.push(...wordsToRuns(words, H, sx, sy));
          if (runs.length) runs[runs.length - 1].hasEOL = true;
        } finally {
          if (!whole) {
            crop.width = 0;
            crop.height = 0;
          }
          if (prepared.canvas !== crop) {
            prepared.canvas.width = 0;
            prepared.canvas.height = 0;
          }
        }
      }
      const view: [number, number, number, number] = [0, 0, W, H];
      for (const c of detectOnPage(runs, view, page.index, opts.deep ? 'deep' : 'ocr')) {
        // detectOnPage returns rects in displayed-image fractions; store them unrotated.
        out.push({ ...c, rects: c.rects.map((r) => toUnrotatedRect(r, page.rotation)), fromImage: true });
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      pdfPage.cleanup();
    }
  }
  opts.onProgress?.(targets.length, targets.length);
  return out;
}
