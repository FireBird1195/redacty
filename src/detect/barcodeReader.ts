/** Reads the codes in a page's picture. Runs in barcodeWorker.ts, off the page's own thread. */

type Reader = typeof import('zxing-wasm/reader');
let readerPromise: Promise<Reader> | null = null;

/**
 * Loads the barcode reader on first use. Its WebAssembly file is served from
 * our own site (public/barcode); the library's default is a CDN, which we
 * must never contact.
 */
function getReader(base: string): Promise<Reader> {
  readerPromise ??= import('zxing-wasm/reader').then((mod) => {
    mod.prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL('barcode/zxing_reader.wasm', base).href : prefix + path) },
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

/**
 * The reader's WebAssembly file is fetched on first use, and the library
 * remembers a failed fetch for good. So after a failure, throw that reader
 * away and try once more with a fresh one (a dropped connection shouldn't
 * break QR codes for the rest of the visit). If the second try fails too, the
 * page is reported as not checked.
 */
async function readWithRetry<T>(base: string, read: (r: Reader) => Promise<T>): Promise<T> {
  const attempt = async () => {
    const reader = await getReader(base);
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

type ReadOptions = Parameters<Reader['readBarcodes']>[1];

export interface Pt {
  x: number;
  y: number;
}

/** A code that was read: what kind, what it says, and its corners in the picture's pixels. */
export interface Code {
  format: string;
  text: string;
  corners: Pt[];
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const context = (canvas: Canvas) => canvas.getContext('2d', { willReadFrequently: true }) as Ctx;

/**
 * The reader turns the page by quarter turns itself, but a barcode tilted
 * by 15 to 45 degrees is read along the wrong lines and missed. Two extra
 * reads of the page turned by 30 and 60 degrees cover those. They look only
 * for bar codes and PDF417, the kinds that need it in our tests.
 */
const TILTS = [30, 60];
const TILTED_FORMATS = ['AllLinear', 'PDF417'] as const;

/**
 * Reads one page's picture four times: as it is, at half size, and at half
 * size with each tilt. `base` is the page's own address, which the library's
 * file is next to; `whiteCanvas` makes a canvas wherever this is running.
 */
export async function readPicture(picture: HTMLCanvasElement | ImageBitmap, base: string, whiteCanvas: (w: number, h: number) => Canvas): Promise<Code[]> {
  const [W, H] = [picture.width, picture.height];
  const canvases: Canvas[] = [];
  const blank = (w: number, h: number) => {
    const canvas = whiteCanvas(w, h);
    canvases.push(canvas);
    return canvas;
  };
  const read = async (canvas: Canvas, options: ReadOptions, unrotate: (p: Pt) => Pt): Promise<Code[]> => {
    const image = context(canvas).getImageData(0, 0, canvas.width, canvas.height);
    const results = await readWithRetry(base, (r) => r.readBarcodes(image, { tryHarder: true, maxNumberOfSymbols: 32, ...options }));
    return results
      .filter((r) => r.isValid)
      .map(({ format, text, position: p }) => ({ format, text, corners: [p.topLeft, p.topRight, p.bottomLeft, p.bottomRight].map(unrotate) }));
  };
  try {
    const full = blank(W, H);
    context(full).drawImage(picture, 0, 0);
    const codes = await read(full, {}, ({ x, y }) => ({ x, y }));

    // The same page at half size, drawn smoothly.
    const half = blank(Math.max(1, Math.round(W / 2)), Math.max(1, Math.round(H / 2)));
    const hctx = context(half);
    hctx.imageSmoothingQuality = 'high';
    hctx.drawImage(full, 0, 0, half.width, half.height);
    const toFull = (p: Pt) => ({ x: (p.x * W) / half.width, y: (p.y * H) / half.height });
    codes.push(...(await read(half, {}, toFull)));

    // The half-size page turned by each tilt, read for bar codes only.
    for (const deg of TILTS) {
      const a = (deg * Math.PI) / 180;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [w, h] = [half.width, half.height];
      const tw = Math.ceil(w * c + h * s);
      const th = Math.ceil(w * s + h * c);
      const turned = blank(tw, th);
      const tctx = context(turned);
      tctx.translate(tw / 2, th / 2);
      tctx.rotate(a);
      tctx.drawImage(half, -w / 2, -h / 2);
      // Back from the turned picture to the half-size page, then to full size.
      const back = (p: Pt) => {
        const [dx, dy] = [p.x - tw / 2, p.y - th / 2];
        return toFull({ x: dx * c + dy * s + w / 2, y: -dx * s + dy * c + h / 2 });
      };
      codes.push(...(await read(turned, { formats: [...TILTED_FORMATS] }, back)));
    }
    return codes;
  } finally {
    for (const canvas of canvases) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
