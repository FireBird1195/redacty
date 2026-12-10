import { clampRect, toUnrotatedRect } from '../geometry/coords';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo, Rotation } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';

/** About 144 DPI: enough for printed QR codes, small enough to be quick. */
const BARCODE_SCALE = 2;
const BARCODE_MAX_SIDE = 3000;

/** 2D codes can hold a lot (an Aadhaar QR holds the whole card), so we name them apart. */
const TWO_D = new Set(['QRCode', 'MicroQRCode', 'rMQRCode', 'DataMatrix', 'Aztec', 'PDF417', 'MaxiCode']);

export function describeFormat(format: string): string {
  if (format === 'QRCode' || format === 'MicroQRCode' || format === 'rMQRCode') return 'QR code';
  if (TWO_D.has(format)) return `2D code (${format})`;
  return `Barcode (${format})`;
}

export interface Pt {
  x: number;
  y: number;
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

type Reader = typeof import('zxing-wasm/reader');
let readerPromise: Promise<Reader> | null = null;

/**
 * Loads the barcode reader on first use. Its WebAssembly file is served from
 * our own site (public/barcode); the library's default is a CDN, which we
 * must never contact.
 */
function getReader(): Promise<Reader> {
  readerPromise ??= import('zxing-wasm/reader').then((mod) => {
    mod.prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL('barcode/zxing_reader.wasm', document.baseURI).href : prefix + path) },
      fireImmediately: false,
    });
    return mod;
  }).catch((err) => {
    // Don't keep a failed download: the next file tries again (after a dropped connection, say).
    readerPromise = null;
    throw err;
  });
  return readerPromise;
}

/** Downloads and starts the reader early (small: about 1 MB), so it also works if the connection drops later. */
export async function warmBarcodeReader(): Promise<void> {
  await readWithRetry((r) => r.readBarcodes(new ImageData(1, 1), {}));
}

/**
 * The reader's WebAssembly file is fetched on first use, and the library
 * remembers a failed fetch for good. So after a failure, throw that reader
 * away and try once more with a fresh one (a dropped connection shouldn't
 * break QR codes for the rest of the visit). If the second try fails too, the
 * page is reported as not checked.
 */
async function readWithRetry<T>(read: (r: Reader) => Promise<T>): Promise<T> {
  const attempt = async () => {
    const reader = await getReader();
    try {
      return await read(reader);
    } catch (err) {
      reader.purgeZXingModule();
      readerPromise = null;
      throw err;
    }
  };
  try {
    return await attempt();
  } catch {
    return attempt();
  }
}

/** Renders one page and looks for any QR code or barcode on it. */
export async function findBarcodesOnPage(doc: PDFDocumentProxy, page: PageInfo): Promise<DetectionCandidate[]> {
  const sideways = page.rotation === 90 || page.rotation === 270;
  const [wPt, hPt] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
  const scale = Math.min(BARCODE_SCALE, BARCODE_MAX_SIDE / Math.max(wPt, hPt));
  const pdfPage = await doc.getPage(page.index + 1);
  const canvas = document.createElement('canvas');
  try {
    const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pdfPage.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS }).promise;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const results = await readWithRetry((r) => r.readBarcodes(image, { tryHarder: true, maxNumberOfSymbols: 32 }));
    return results
      .filter((r) => r.isValid)
      .map((r, k) => {
        const { topLeft, topRight, bottomLeft, bottomRight } = r.position;
        const preview = previewContent(r.text);
        return {
          id: `barcode-${page.index}-${k}`,
          page: page.index,
          category: 'barcode' as const,
          matchedText: preview ? `${describeFormat(r.format)}: ${preview}` : describeFormat(r.format),
          rects: [cornersToRect([topLeft, topRight, bottomLeft, bottomRight], canvas.width, canvas.height, page.rotation)],
          validation: 'format-and-checksum' as const,
        };
      });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    pdfPage.cleanup();
  }
}
