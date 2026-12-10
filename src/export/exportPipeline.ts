import { findMatches } from '../detect/match';
import { toCanvasPixels } from '../geometry/coords';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { PageInfo } from '../types/pdf';
import type { RedactionRect } from '../types/redaction';
import { QUALITY_DPI, QUALITY_JPEG, type ExportPage, type ExportProgress, type ExportQuality, type ExportResult } from '../types/export';
import { addImagePage, createOutputDocument, saveOutput } from './build';
import { burnRedactions, verifyBurned } from './burn';
import { verifyOutput } from './verify';

/**
 * The largest canvas we create during export. iOS Safari refuses canvases
 * above ~16.7 million pixels and returns a blank image instead of an error,
 * so we stay below it and lower the resolution for very large pages.
 */
export const MAX_EXPORT_PIXELS = 16_000_000;

export type ExportErrorKind = 'cancelled' | 'render-failed' | 'burn-failed' | 'verification-failed' | 'unknown';

export class ExportError extends Error {
  readonly kind: ExportErrorKind;
  constructor(message: string, kind: ExportErrorKind) {
    super(message);
    this.name = 'ExportError';
    this.kind = kind;
  }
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
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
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
      if (!verifyBurned(ctx, pixelRects)) {
        throw new ExportError(`Redaction on page ${index + 1} could not be confirmed`, 'burn-failed');
      }

      const jpeg = await canvasToJpeg(canvas, QUALITY_JPEG[o.quality]);
      check();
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
  const verification = await verifyOutput(bytes, o.pages, o.sourcePages);
  if (!verification.passed) {
    const failed = verification.checks.filter((c) => !c.passed).map((c) => c.label).join('; ');
    throw new ExportError(`The redacted file failed its safety checks: ${failed}`, 'verification-failed');
  }

  return {
    bytes,
    fileName: safeOutputName(o.fileName),
    pageCount: o.pages.length,
    minDpi: Number.isFinite(minDpi) ? minDpi : 0,
    verification,
  };
}

/**
 * The output file's name. File names often carry the very details being
 * redacted ("Asha_PAN_ABCPT1234Q.pdf"), so if the same detection rules find
 * anything in the name, we use a neutral name instead.
 */
export function safeOutputName(original: string): string {
  const base = original.replace(/\.pdf$/i, '');
  const spaced = base.replace(/[_]+/g, ' ');
  if (findMatches(spaced).length > 0 || findMatches(base).length > 0) return 'redacted-document.pdf';
  // Keep it a plain, portable file name.
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what we strip
  const clean = base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[-\s]+|[-\s]+$/g, '').slice(0, 120) || 'document';
  return `${clean}-redacted.pdf`;
}
