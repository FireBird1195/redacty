/**
 * The limits and checks every export shares: how big a canvas may be, how much
 * memory a finished file may take on this device (so long scans still export
 * on cheap phones), and that every box really is black. The export itself is
 * in combinedPdf.ts (PDFs) and photo.ts (photos).
 */
import type { NormalizedRect } from '../types/redaction';
import type { ExportQuality } from '../types/export';
import { canCheckPixels, verifyBurned } from './burn';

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
      `This document is too big to export on this device in one go (the images pass ${mb} MB by page ${pageIndex + 1} of ${pageCount}). ${quality === 'smallest' ? 'Try ' : 'Try a lower quality, or '}leaving some pages out and exporting in parts.`,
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
