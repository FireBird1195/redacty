/**
 * Several photos in one PDF, laid out on paper the way the person chose. Each
 * photo is redacted on its own canvas, exactly as when it is saved as a photo,
 * then placed on a page of a brand-new PDF, which gets the same checks as
 * every other PDF.
 */
import { QUALITY_DPI, QUALITY_JPEG, type ExportProgress, type ExportQuality, type ExportResult } from '../types/export';
import { addPhotosPage, createOutputDocument, saveOutput } from './build';
import { exportBudgetBytes, ExportError, memoryBudget } from './exportPipeline';
import { tidyFileName } from './outputName';
import { cellsOf, fitIn, intoPages, PAPERS, paperSize, type PageSetup, type Place } from './pageSetup';
import { drawRedacted, encodeCanvas, freeCanvas, stopIfCancelled, type PhotoToRedact } from './photo';
import { verifyOutput } from './verify';

export interface PhotosPdfOptions {
  photos: PhotoToRedact[];
  setup: PageSetup;
  quality: ExportQuality;
  outputName?: string;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

export async function exportPhotosPdf({ photos, setup, quality, outputName, signal, onProgress }: PhotosPdfOptions): Promise<ExportResult> {
  const doc = await createOutputDocument();
  const { width, height } = paperSize(setup);
  const cells = cellsOf(setup);
  const pages = intoPages(photos, setup.perPage);
  const perPoint = QUALITY_DPI[quality] / 72;
  const spend = memoryBudget(exportBudgetBytes(), pages.length, quality);
  const total = photos.length;
  let done = 0;

  for (const [i, page] of pages.entries()) {
    const placed: { jpeg: Uint8Array; at: Place }[] = [];
    for (const [n, photo] of page.entries()) {
      stopIfCancelled(signal);
      onProgress?.({ phase: 'rendering', done, total });
      const { canvas } = await drawRedacted(
        photo,
        `Photo ${done + 1}`,
        (aspect) => {
          const at = fitIn(cells[n], aspect);
          return { width: Math.round(at.width * perPoint), height: Math.round(at.height * perPoint) };
        },
        signal,
      );
      try {
        const at = fitIn(cells[n], canvas.width / canvas.height);
        const jpeg = await encodeCanvas(canvas, 'jpg', QUALITY_JPEG[quality]);
        spend(jpeg.length, i);
        placed.push({ jpeg, at });
      } finally {
        freeCanvas(canvas);
      }
      done++;
    }
    await addPhotosPage(doc, width, height, placed);
  }

  stopIfCancelled(signal);
  onProgress?.({ phase: 'building', done: total, total });
  const bytes = await saveOutput(doc);
  stopIfCancelled(signal);
  onProgress?.({ phase: 'verifying', done: total, total });
  let verification;
  try {
    verification = await verifyOutput(
      bytes,
      pages.map((_, index) => ({ index, rotation: 0 })),
      pages.map((_, index) => ({ index, widthPt: width, heightPt: height, rotation: 0 })),
      signal,
    );
  } catch (err) {
    stopIfCancelled(signal);
    throw err;
  }
  stopIfCancelled(signal);
  if (!verification.passed) {
    const failed = verification.checks.filter((c) => !c.passed).map((c) => c.label).join('; ');
    throw new ExportError(`The redacted file failed its safety checks: ${failed}`, 'verification-failed');
  }
  const paper = `${PAPERS[setup.paper].name}, ${setup.landscape ? 'landscape' : 'portrait'}`;
  return {
    bytes,
    format: 'pdf',
    fileName: tidyFileName(outputName || 'redacted-photos'),
    pageCount: pages.length,
    paper,
    minDpi: QUALITY_DPI[quality],
    verification,
  };
}
