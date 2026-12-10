import type { PDFDocumentProxy, RenderTask } from './pdfjs';

export interface RenderHandle {
  promise: Promise<void>;
  cancel: () => void;
}

/**
 * Draws one page into a canvas.
 *
 * @param scale      CSS pixels per PDF point (from zoom and fit-to-width)
 * @param pixelRatio real canvas pixels per CSS pixel (device pixel ratio, capped)
 *
 * PDF.js applies the page's own /Rotate automatically when we ask for its
 * viewport, so rotated pages appear the right way up.
 * Rendering can be cancelled, which matters when the user scrolls or zooms
 * quickly: we abandon stale renders instead of queueing them.
 */
export function renderPageToCanvas(
  doc: PDFDocumentProxy,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale: number,
  pixelRatio: number,
): RenderHandle {
  let task: RenderTask | null = null;
  let cancelled = false;

  const promise = (async () => {
    const page = await doc.getPage(pageIndex + 1);
    if (cancelled) return;
    const viewport = page.getViewport({ scale: scale * pixelRatio });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    task = page.render({ canvas, viewport });
    try {
      await task.promise;
    } catch (err) {
      if ((err as { name?: string })?.name === 'RenderingCancelledException') return;
      throw err;
    } finally {
      page.cleanup();
    }
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      task?.cancel();
    },
  };
}

/**
 * Frees a canvas's pixel memory. Browsers keep the full backing store alive
 * while the element exists; shrinking it to 0x0 releases it immediately,
 * which matters on phones with many pages.
 */
export function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}
