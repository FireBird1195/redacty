/**
 * Makes a finished PDF, one thing at a time:
 *   draw it to pixels -> paint boxes black -> check they're black ->
 *   encode as JPEG -> place it on a page of a brand-new PDF -> free the canvas.
 * Then reopens the result and checks it before returning anything.
 *
 * The things can be pages of any number of files, and photos, in any order. A
 * single document exported on its own is the same job with one file.
 */
import { toCanvasPixels } from '../geometry/coords';
import { displayedSizePt } from '../geometry/viewport';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import { QUALITY_DPI, QUALITY_JPEG, type ExportProgress, type ExportQuality, type ExportResult } from '../types/export';
import type { PageInfo } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';
import { addSheet, createOutputDocument, plainPassword, saveLocked, saveOutput } from './build';
import { burnRedactions, makeGrey } from './burn';
import { confirmBurned, exportBudgetBytes, ExportError, exportScale, memoryBudget } from './exportPipeline';
import { tidyFileName } from './outputName';
import { dimensions, layOut, PAPERS, type PageSetup, type Place, type Shape } from './pageSetup';
import { drawRedacted, encodeCanvas, freeCanvas, stopIfCancelled, type PhotoToRedact } from './photo';
import { verifyOutput } from './verify';

/** One page or photo to put in the PDF. */
export interface Piece {
  shape: Shape;
  /** Draws it with its boxes burned in and checked. `perPoint`: pixels for each point of its own size. The caller frees the canvas. */
  draw: (perPoint: number, signal?: AbortSignal) => Promise<HTMLCanvasElement>;
}

/** A photo, drawn from the photo itself. It is never made bigger than it was. */
export const photoPiece = (photo: PhotoToRedact, shape: Shape, name: string): Piece => ({
  shape,
  draw: async (perPoint, signal) =>
    (await drawRedacted(photo, name, () => ({ width: Math.round(shape.width * perPoint), height: Math.round(shape.height * perPoint) }), signal)).canvas,
});

/** A page of an open PDF. `info` has the turn to give it. */
export function pagePiece(open: () => Promise<PDFDocumentProxy>, info: PageInfo, boxes: NormalizedRect[], name: string, grey = false): Piece {
  const shape = { ...displayedSizePt(info), photo: false };
  return {
    shape,
    draw: async (perPoint, signal) => {
      const scale = Math.min(perPoint, exportScale(shape.width, shape.height, perPoint * 72));
      const proxy = await open();
      stopIfCancelled(signal);
      const canvas = document.createElement('canvas');
      try {
        const page = await proxy.getPage(info.index + 1);
        const viewport = page.getViewport({ scale, rotation: info.rotation });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx || canvas.width === 0 || canvas.height === 0) throw new ExportError(`Your device could not create an image for ${name}`, 'render-failed');
        // White background first: PDF pages without a background would
        // otherwise become black when encoded as JPEG.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        try {
          await page.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS, background: 'rgb(255,255,255)' }).promise;
        } catch (err) {
          throw new ExportError(`${name[0].toUpperCase()}${name.slice(1)} could not be drawn: ${(err as Error).message}`, 'render-failed');
        } finally {
          page.cleanup();
        }
        stopIfCancelled(signal);
        if (grey) makeGrey(ctx);
        const pixelRects = boxes.map((r) => toCanvasPixels(r, info, scale * (canvas.width / viewport.width)));
        burnRedactions(ctx, pixelRects);
        confirmBurned(ctx, pixelRects, name);
        return canvas;
      } catch (err) {
        freeCanvas(canvas);
        throw err;
      }
    },
  };
}

const pageJpeg = (canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error('Could not encode page image'))), 'image/jpeg', quality);
  });

export interface PdfOptions {
  pieces: Piece[];
  setup: PageSetup;
  quality: ExportQuality;
  /** Lock the finished file with this. */
  password?: string;
  outputName?: string;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

/** Throws rather than hand back a file that failed any check. */
export async function exportPdf({ pieces, setup, quality, password, outputName, signal, onProgress }: PdfOptions): Promise<ExportResult> {
  const doc = await createOutputDocument();
  const sheets = layOut(pieces.map((p) => p.shape), setup);
  const asked = QUALITY_DPI[quality];
  const spend = memoryBudget(exportBudgetBytes(), sheets.length, quality);
  const total = pieces.length;
  let minDpi = asked;
  let done = 0;

  for (const [i, sheet] of sheets.entries()) {
    const pictures: { jpeg: Uint8Array; at: Place }[] = [];
    for (const at of sheet.places) {
      stopIfCancelled(signal);
      onProgress?.({ phase: 'rendering', done, total });
      const { shape, draw } = pieces[done];
      const canvas = await draw((at.width / shape.width) * (asked / 72), signal);
      try {
        // A photo with fewer pixels than asked for isn't the device's doing.
        if (!shape.photo) minDpi = Math.min(minDpi, Math.round((canvas.width / at.width) * 72));
        const jpeg = shape.photo ? await encodeCanvas(canvas, 'jpg', QUALITY_JPEG[quality]) : await pageJpeg(canvas, QUALITY_JPEG[quality]);
        spend(jpeg.length, i);
        pictures.push({ jpeg, at });
      } finally {
        // Release pixel memory immediately; on phones this is what keeps
        // a 50-page export from crashing the tab.
        freeCanvas(canvas);
      }
      done++;
    }
    await addSheet(doc, sheet, pictures);
  }

  stopIfCancelled(signal);
  onProgress?.({ phase: 'building', done: total, total });
  const check = async (bytes: Uint8Array, lockedWith?: string) => {
    stopIfCancelled(signal);
    onProgress?.({ phase: 'verifying', done: total, total });
    let verification;
    try {
      verification = await verifyOutput(
        bytes,
        sheets.map((_, index) => ({ index, rotation: 0 })),
        sheets.map((s, index) => ({ index, widthPt: s.width, heightPt: s.height, rotation: 0 })),
        signal,
        lockedWith,
      );
    } catch (err) {
      stopIfCancelled(signal); // cancelled while checking: report it as a cancel, never a result
      throw err;
    }
    stopIfCancelled(signal);
    if (!verification.passed) {
      const failed = verification.checks.filter((c) => !c.passed).map((c) => c.label).join('; ');
      throw new ExportError(`The redacted file failed its safety checks: ${failed}`, 'verification-failed');
    }
    return verification;
  };
  let bytes = await saveOutput(doc);
  let verification = await check(bytes);
  const lockWith = password && plainPassword(password);
  if (lockWith) {
    // Checked open first, when nothing can hide; then locked, and checked again as the file people get.
    bytes = await saveLocked(doc, lockWith);
    verification = await check(bytes, lockWith);
  }
  return {
    bytes,
    format: 'pdf',
    fileName: tidyFileName(outputName ?? ''),
    pageCount: sheets.length,
    ...(setup.paper === 'same' ? {} : { paper: setup.paper === 'custom' ? dimensions('custom', setup.custom, setup.custom.unit) : PAPERS[setup.paper].name }),
    minDpi,
    askedDpi: asked,
    ...(lockWith ? { password: lockWith } : {}),
    verification,
  };
}
