import { clampRect, toUnrotatedRect } from '../geometry/coords';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo, Rotation } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';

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

/**
 * The reader turns the page by quarter turns itself, but a barcode tilted
 * by 15 to 45 degrees is read along the wrong lines and missed. Two extra
 * reads of the page turned by 30 and 60 degrees cover those. They look only
 * for bar codes and PDF417, the kinds that need it in our tests.
 */
const TILTS = [30, 60];
const TILTED_FORMATS = ['AllLinear', 'PDF417'] as const;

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

/** One read: where the code is (corners in the given image's pixels), and what it says. */
interface Found {
  format: string;
  text: string;
  rect: NormalizedRect;
}

type ReadOptions = Parameters<Reader['readBarcodes']>[1];

async function readImage(canvas: HTMLCanvasElement, options: ReadOptions, unrotate: (p: Pt) => Pt, rotation: Rotation, origW: number, origH: number): Promise<Found[]> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const results = await readWithRetry((r) => r.readBarcodes(image, { tryHarder: true, maxNumberOfSymbols: 32, ...options }));
  return results
    .filter((r) => r.isValid)
    .map((r) => {
      const { topLeft, topRight, bottomLeft, bottomRight } = r.position;
      return { format: r.format, text: r.text, rect: cornersToRect([topLeft, topRight, bottomLeft, bottomRight].map(unrotate), origW, origH, rotation) };
    });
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
 * Keeps one result per code. Earlier reads win: a later read of the same code
 * (same contents, or mostly the same place) is dropped, so a tilted read can't
 * add a second, garbled reading of a code that was already found.
 */
export function mergeReads(reads: Found[]): Found[] {
  const kept: Found[] = [];
  for (const f of reads) {
    if (kept.some((k) => (k.format === f.format && k.text === f.text) || overlapShare(k.rect, f.rect) > 0.5)) continue;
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
  const canvases: HTMLCanvasElement[] = [];
  const same = (p: Pt) => p;
  try {
    const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
    const full = whiteCanvas(Math.floor(viewport.width), Math.floor(viewport.height));
    canvases.push(full);
    await pdfPage.render({ canvas: full, canvasContext: full.getContext('2d')!, viewport, annotationMode: RENDER_ANNOTATIONS }).promise;
    const W = full.width;
    const H = full.height;
    const reads = await readImage(full, {}, same, page.rotation, W, H);

    // The same page at half size, drawn smoothly.
    const half = whiteCanvas(Math.max(1, Math.round(W / 2)), Math.max(1, Math.round(H / 2)));
    canvases.push(half);
    const hctx = half.getContext('2d')!;
    hctx.imageSmoothingQuality = 'high';
    hctx.drawImage(full, 0, 0, half.width, half.height);
    const toFull = (p: Pt) => ({ x: (p.x * W) / half.width, y: (p.y * H) / half.height });
    reads.push(...(await readImage(half, {}, toFull, page.rotation, W, H)));

    // The half-size page turned by each tilt, read for bar codes only.
    for (const deg of TILTS) {
      const a = (deg * Math.PI) / 180;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [w, h] = [half.width, half.height];
      const tw = Math.ceil(w * c + h * s);
      const th = Math.ceil(w * s + h * c);
      const turned = whiteCanvas(tw, th);
      canvases.push(turned);
      const tctx = turned.getContext('2d')!;
      tctx.translate(tw / 2, th / 2);
      tctx.rotate(a);
      tctx.drawImage(half, -w / 2, -h / 2);
      // Back from the turned picture to the half-size page, then to full size.
      const back = (p: Pt) => {
        const [dx, dy] = [p.x - tw / 2, p.y - th / 2];
        return toFull({ x: dx * c + dy * s + w / 2, y: -dx * s + dy * c + h / 2 });
      };
      reads.push(...(await readImage(turned, { formats: [...TILTED_FORMATS] }, back, page.rotation, W, H)));
    }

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
    for (const cv of canvases) {
      cv.width = 0;
      cv.height = 0;
    }
    pdfPage.cleanup();
  }
}
