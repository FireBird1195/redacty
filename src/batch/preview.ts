import { releaseCanvas, renderPageToCanvas } from '../pdf/render';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { PageInfo } from '../types/pdf';
import { displayedSizePt } from '../geometry/viewport';
import type { BatchFile } from './types';

/** Sharp enough for the previews panel, small enough to keep fifty of. */
const WIDTH = 320;

/** A small picture of a file's first page, so the file itself can be closed. */
export async function drawPreview(proxy: PDFDocumentProxy, page: PageInfo): Promise<BatchFile['preview']> {
  const size = displayedSizePt(page);
  const canvas = document.createElement('canvas');
  try {
    await renderPageToCanvas(proxy, page.index, canvas, WIDTH / size.width, 1, page.rotation).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    return blob ? { url: URL.createObjectURL(blob), aspect: size.width / size.height, rotation: page.rotation, bytes: blob.size } : undefined;
  } catch {
    return undefined; // the preview is a help, not a must
  } finally {
    releaseCanvas(canvas);
  }
}
