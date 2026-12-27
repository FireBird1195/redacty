/**
 * The export: turns the open document plus the user's boxes into a new,
 * image-only PDF, then verifies it. See exportRedactedPdf below for the steps.
 * Memory is budgeted per device so long scans still export on cheap phones.
 */
import { toCanvasPixels } from '../geometry/coords';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { PageInfo } from '../types/pdf';
import type { NormalizedRect, RedactionRect } from '../types/redaction';
import { QUALITY_DPI, QUALITY_JPEG, type ExportPage, type ExportProgress, type ExportQuality, type ExportResult } from '../types/export';
import { addImagePage, createOutputDocument, saveOutput } from './build';
import { burnRedactions, canCheckPixels, verifyBurned } from './burn';
import { verifyOutput } from './verify';
import { safeOutputName, tidyFileName } from './outputName';

export { safeOutputName } from './outputName';

/**
 * The largest canvas we create during export. iOS Safari refuses canvases
 * above ~16.7 million pixels and returns a blank image instead of an error,
 * so we stay below it and lower the resolution for very large pages.
 */
export const MAX_EXPORT_PIXELS = 16_000_000;

export type ExportErrorKind = 'cancelled' | 'too-large' | 'render-failed' | 'burn-failed' | 'verification-failed' | 'unknown';

/**
 * A ceiling for the whole document, not just one page. Freeing each canvas
 * keeps one page small, but the finished page images add up: they sit in the
 * new PDF, then in its saved bytes, then in the copy opened for checking and
 * for the preview (roughly four copies at the end). So the encoded images may
 * use at most 1/16 of the device's memory where the browser says how much
 * there is, or a cautious fixed amount where it doesn't.
 */
export function exportBudgetBytes(env: { deviceMemoryGb?: number; phone?: boolean } = deviceInfo()): number {
  const MB = 1024 * 1024;
  if (env.deviceMemoryGb) return Math.min(512, Math.max(96, (env.deviceMemoryGb * 1024) / 16)) * MB;
  return (env.phone ? 150 : 400) * MB;
}

function deviceInfo() {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return { deviceMemoryGb: nav?.deviceMemory, phone };
}

/**
 * Keeps count of the finished page images and stops the export, cleanly and
 * with advice, the moment they pass the budget: before the browser runs out
 * of memory and reloads the tab. Returns the function to call after each page.
 */
export function memoryBudget(budget: number, pageCount: number, quality: ExportQuality) {
  let used = 0;
  return (bytes: number, pageIndex: number) => {
    used += bytes;
    if (used <= budget) return;
    const mb = Math.round(budget / (1024 * 1024));
    throw new ExportError(
      `This document is too big to export on this device in one go (the images pass ${mb} MB by page ${pageIndex + 1} of ${pageCount}). ${quality === 'high' ? 'Try Balanced quality, or ' : 'Try '}leaving some pages out and exporting in parts.`,
      'too-large',
    );
  };
}

export class ExportError extends Error {
  readonly kind: ExportErrorKind;
  constructor(message: string, kind: ExportErrorKind) {
    super(message);
    this.name = 'ExportError';
    this.kind = kind;
  }
}

/** Stops the export unless every painted box reads back as black. */
export function confirmBurned(ctx: CanvasRenderingContext2D, pixelRects: NormalizedRect[], where: string) {
  if (verifyBurned(ctx, pixelRects)) return;
  if (!canCheckPixels()) {
    throw new ExportError(
      "This browser's privacy setting hides page images from the page itself, so the boxes can't be checked. Try another browser, or allow canvas access for this site.",
      'burn-failed',
    );
  }
  throw new ExportError(`Redaction on ${where} could not be confirmed`, 'burn-failed');
}

/** Points-per-inch is 72, so scale = dpi / 72, reduced if the canvas would be too large. */
export function exportScale(widthPt: number, heightPt: number, dpi: number, maxPixels = MAX_EXPORT_PIXELS): number {
  const scale = dpi / 72;
  const pixels = widthPt * scale * heightPt * scale;
  return pixels <= maxPixels ? scale : Math.sqrt(maxPixels / (widthPt * heightPt));
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error('Could not encode page image'))),
      'image/jpeg',
      quality,
    );
  });
}

export interface ExportOptions {
  proxy: PDFDocumentProxy;
  sourcePages: PageInfo[];
  pages: ExportPage[];
  boxes: RedactionRect[];
  quality: ExportQuality;
  fileName: string;
  /** The name the person chose in the export dialog, if any. */
  outputName?: string;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
  /** Overrides the memory ceiling (for tests). */
  budgetBytes?: number;
}

/**
 * Destructive export, one page at a time:
 *   render page to pixels -> paint boxes black -> check they're black ->
 *   encode as JPEG -> add to a brand-new PDF -> free the canvas.
 * Then reopen the result and verify it. Any failure stops the export; we
 * never hand over a partial or unverified file.
 */
export async function exportRedactedPdf(o: ExportOptions): Promise<ExportResult> {
  const check = () => {
    if (o.signal?.aborted) throw new ExportError('Export cancelled', 'cancelled');
  };
  const out = await createOutputDocument();
  let minDpi = Infinity;
  const spend = memoryBudget(o.budgetBytes ?? exportBudgetBytes(), o.pages.length, o.quality);

  for (let i = 0; i < o.pages.length; i++) {
    check();
    o.onProgress?.({ phase: 'rendering', done: i, total: o.pages.length });
    const { index, rotation } = o.pages[i];
    const info = o.sourcePages[index];
    const sideways = rotation === 90 || rotation === 270;
    const [wPt, hPt] = sideways ? [info.heightPt, info.widthPt] : [info.widthPt, info.heightPt];
    const scale = exportScale(wPt, hPt, QUALITY_DPI[o.quality]);
    minDpi = Math.min(minDpi, Math.round(scale * 72));

    const canvas = document.createElement('canvas');
    try {
      const page = await o.proxy.getPage(index + 1);
      const viewport = page.getViewport({ scale, rotation });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx || canvas.width === 0 || canvas.height === 0) {
        throw new ExportError(`Your device could not create an image for page ${index + 1}`, 'render-failed');
      }
      // White background first: PDF pages without a background would
      // otherwise become black when encoded as JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      try {
        await page.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS, background: 'rgb(255,255,255)' }).promise;
      } catch (err) {
        throw new ExportError(`Page ${index + 1} could not be drawn: ${(err as Error).message}`, 'render-failed');
      } finally {
        page.cleanup();
      }
      check();

      const pageInfo = { ...info, rotation };
      const pixelRects = o.boxes.filter((b) => b.page === index).map((b) => toCanvasPixels(b.rect, pageInfo, scale * (canvas.width / viewport.width)));
      burnRedactions(ctx, pixelRects);
      confirmBurned(ctx, pixelRects, `page ${index + 1}`);

      const jpeg = await canvasToJpeg(canvas, QUALITY_JPEG[o.quality]);
      check();
      spend(jpeg.length, i);
      await addImagePage(out, jpeg, wPt, hPt);
    } finally {
      // Release pixel memory immediately; on phones this is what keeps
      // a 50-page export from crashing the tab.
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  o.onProgress?.({ phase: 'building', done: o.pages.length, total: o.pages.length });
  const bytes = await saveOutput(out);
  check();

  o.onProgress?.({ phase: 'verifying', done: o.pages.length, total: o.pages.length });
  let verification;
  try {
    verification = await verifyOutput(bytes, o.pages, o.sourcePages, o.signal);
  } catch (err) {
    check(); // cancelled while checking: report it as a cancel, never a result
    throw err;
  }
  check();
  if (!verification.passed) {
    const failed = verification.checks.filter((c) => !c.passed).map((c) => c.label).join('; ');
    throw new ExportError(`The redacted file failed its safety checks: ${failed}`, 'verification-failed');
  }

  return {
    bytes,
    format: 'pdf',
    fileName: o.outputName ? tidyFileName(o.outputName) : safeOutputName(o.fileName),
    pageCount: o.pages.length,
    minDpi: Number.isFinite(minDpi) ? minDpi : 0,
    verification,
  };
}
