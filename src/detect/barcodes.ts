import { clampRect, toUnrotatedRect } from '../geometry/coords';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo, Rotation } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';
import type { Code, Pt } from './barcodeReader';
import type { FromBarcodeWorker, ToBarcodeWorker } from './barcodeWorker';

/**
 * Pages are read at about 288 DPI, then again at half that. In our tests
 * (13 Dec 2026, 432 codes), a code whose smallest square or bar was under
 * about 1.5 pixels at the old 144 DPI was often missed; doubling the detail
 * fixed most of those. Photos keep up to about 300 DPI on an A4 page, so they
 * gain too. The half-size read keeps big, coarse codes that the reader finds
 * more easily small. 4096 pixels is the largest side every phone browser
 * draws reliably.
 */
const BARCODE_SCALE = 4;
const BARCODE_MAX_SIDE = 4096;

/** 2D codes can hold a lot (an Aadhaar QR holds the whole card), so we name them apart. */
const TWO_D = new Set(['QRCode', 'MicroQRCode', 'rMQRCode', 'DataMatrix', 'Aztec', 'PDF417', 'MaxiCode']);

export function describeFormat(format: string): string {
  if (format === 'QRCode' || format === 'MicroQRCode' || format === 'rMQRCode') return 'QR code';
  if (TWO_D.has(format)) return `2D code (${format})`;
  return `Barcode (${format})`;
}

/**
 * Turns the four corner points zxing reports (pixels of the displayed page
 * image) into a padded box in stored page fractions. Corners can be skewed or
 * rotated, so we take their bounding box, then pad by 8% of the code's size
 * plus 4 pixels, so the box always covers the whole symbol.
 */
export function cornersToRect(points: Pt[], imageW: number, imageH: number, rotation: Rotation): NormalizedRect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = Math.max(x1 - x0, y1 - y0) * 0.08 + 4;
  const displayed = clampRect({
    x: (x0 - pad) / imageW,
    y: (y0 - pad) / imageH,
    width: (x1 - x0 + 2 * pad) / imageW,
    height: (y1 - y0 + 2 * pad) / imageH,
  });
  return toUnrotatedRect(displayed, rotation);
}

/** Short, local-only preview of what the code contains, so the user can judge it. */
export function previewContent(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  return flat.length > 40 ? `${flat.slice(0, 40)}…` : flat;
}

/** Downloads and starts the reader early (small: about 1 MB), so it also works if the connection drops later. */
export async function warmBarcodeReader(): Promise<void> {
  await readOffThread(whiteCanvas(1, 1));
}

/**
 * The reading happens on its own thread. On a phone one page takes a second
 * or two, and on the page's own thread every tap in that time would wait.
 * Older browsers that can't draw off the page's thread read on it instead.
 */
let thread: Worker | null = null;
let asked = 0;
const waiting = new Map<number, { resolve: (codes: Code[]) => void; reject: (err: Error) => void }>();

function getThread(): Worker {
  if (thread) return thread;
  const w = new Worker(new URL('./barcodeWorker.ts', import.meta.url), { type: 'module', name: 'barcode-reader' });
  w.onmessage = ({ data }: MessageEvent<FromBarcodeWorker>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if ('codes' in data) job?.resolve(data.codes);
    else job?.reject(new Error(data.message));
  };
  // The thread didn't start or has died (a dropped connection, too little memory). The next read starts a new one.
  w.onerror = () => {
    w.terminate();
    thread = null;
    for (const job of waiting.values()) job.reject(new Error('The barcode reader stopped.'));
    waiting.clear();
  };
  return (thread = w);
}

/** Every code in the picture, some perhaps more than once (see mergeReads). */
async function readOffThread(canvas: HTMLCanvasElement): Promise<Code[]> {
  const base = document.baseURI;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    const { readPicture } = await import('./barcodeReader');
    return readPicture(canvas, base, whiteCanvas);
  }
  const picture = await createImageBitmap(canvas);
  const id = ++asked;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    getThread().postMessage({ id, picture, base } satisfies ToBarcodeWorker, [picture]);
  });
}

/** One read: where the code is on the page, and what it says. */
interface Found {
  format: string;
  text: string;
  rect: NormalizedRect;
}

function whiteCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  return canvas;
}

/** How much of the smaller box two boxes share (0 to 1). */
export function overlapShare(a: NormalizedRect, b: NormalizedRect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.min(a.width * a.height, b.width * b.height);
}

/**
 * Keeps one result per code. Earlier reads win: a later read of the same place
 * is dropped, so a tilted read can't add a second, garbled reading of a code
 * that was already found.
 *
 * Reads that say the same thing need to share less of their place, because a
 * tilted read's box is looser. (In our tests, 31 Dec 2026, two reads of one
 * code shared 59% or more.) They do have to share some: the same code printed
 * twice, on a receipt and its counterfoil, is two codes to hide.
 */
export function mergeReads(reads: Found[]): Found[] {
  const kept: Found[] = [];
  for (const f of reads) {
    if (kept.some((k) => overlapShare(k.rect, f.rect) > (k.format === f.format && k.text === f.text ? 0.1 : 0.5))) continue;
    kept.push(f);
  }
  return kept;
}

/** Renders one page and looks for any QR code or barcode on it. */
export async function findBarcodesOnPage(doc: PDFDocumentProxy, page: PageInfo): Promise<DetectionCandidate[]> {
  const sideways = page.rotation === 90 || page.rotation === 270;
  const [wPt, hPt] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
  const scale = Math.min(BARCODE_SCALE, BARCODE_MAX_SIDE / Math.max(wPt, hPt));
  const pdfPage = await doc.getPage(page.index + 1);
  const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
  const canvas = whiteCanvas(Math.floor(viewport.width), Math.floor(viewport.height));
  try {
    await pdfPage.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport, annotationMode: RENDER_ANNOTATIONS }).promise;
    const codes = await readOffThread(canvas);
    const reads = codes.map(({ format, text, corners }) => ({ format, text, rect: cornersToRect(corners, canvas.width, canvas.height, page.rotation) }));

    return mergeReads(reads).map((r, k) => {
      const preview = previewContent(r.text);
      return {
        id: `barcode-${page.index}-${k}`,
        page: page.index,
        category: 'barcode' as const,
        matchedText: preview ? `${describeFormat(r.format)}: ${preview}` : describeFormat(r.format),
        rects: [r.rect],
        validation: 'format-and-checksum' as const,
      };
    });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    pdfPage.cleanup();
  }
}
