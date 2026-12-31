/**
 * Local OCR (optical character recognition): reading text out of pixels.
 *
 * The main reader is docTR (text finder + word reader, two small neural
 * networks) running in its own thread with ONNX Runtime's WebAssembly build
 * (see doctr/worker.ts). It reads photocopies and photos of documents much
 * better than Tesseract did (see docs/review/REVIEW-LOG.md, "Image reader switched to docTR").
 *
 * Its files (about 27 MB: the runtime and the two networks) come from
 * Redacty's own site. On computers they are fetched in the background after
 * the page loads (see main.tsx); on phones, the first time an image needs
 * reading. Nothing is put in browser storage, and no image leaves the device.
 *
 * Words in Hindi are read by a third network (4 MB more), fetched the first
 * time a page has words the main reader can't make out. The older reader
 * below has no Hindi.
 *
 * Browsers whose WebAssembly can't run it (no vector maths: iOS 16.3 and
 * older) get the old Tesseract reader instead (tesseract.ts).
 */
import type { FromWorker, ToWorker } from './doctr/worker';

export interface OcrWord {
  text: string;
  /** Box in the image's pixels. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** True for the last word on a line. */
  endOfLine: boolean;
  confidence: number;
}

/** What one picture says. */
export interface PictureRead {
  words: OcrWord[];
  /** It seems to have Hindi that couldn't be read, because the Hindi reader didn't download. */
  hindiMissing: boolean;
}

export type ReaderKind = 'main' | 'fallback';

/** WebAssembly vector instructions (the main reader's runtime needs them). */
function hasWasmSimd(): boolean {
  try {
    // A tiny module that uses one vector instruction (from wasm-feature-detect).
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch {
    return false;
  }
}

type DownloadListener = (loaded: number, total: number) => void;
const downloadListeners = new Set<DownloadListener>();
let lastDownload: [number, number] | null = null;

let worker: Worker | null = null;
let ready: Promise<ReaderKind> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: PictureRead) => void; reject: (e: Error) => void; onProgress?: (f: number) => void }>();

/** For tests: which reader a browser gets. Set by ?reader=fallback on the page address. */
function forcedFallback(): boolean {
  try {
    return new URLSearchParams(location.search).get('reader') === 'fallback';
  } catch {
    return false;
  }
}

function startWorker(): Promise<void> {
  return new Promise((resolve, reject) => {
    let started = false;
    const w = new Worker(new URL('./doctr/worker.ts', import.meta.url), { type: 'module', name: 'image-reader' });
    worker = w;
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'download') {
        lastDownload = [m.loaded, m.total];
        for (const l of downloadListeners) l(m.loaded, m.total);
      } else if (m.type === 'ready') {
        started = true;
        resolve();
      } else if (m.type === 'load-failed') {
        const err = new Error(m.message) as Error & { network?: boolean };
        err.network = m.network;
        reject(err);
      } else if (m.type === 'progress') pending.get(m.id)?.onProgress?.(m.fraction);
      else if (m.type === 'words') {
        pending.get(m.id)?.resolve({ words: m.words, hindiMissing: m.hindiMissing });
        pending.delete(m.id);
      } else if (m.type === 'read-failed') {
        pending.get(m.id)?.reject(new Error(m.message));
        pending.delete(m.id);
      }
    };
    w.onerror = (e) => {
      e.preventDefault();
      const err = new Error(e.message || 'The image reader stopped.');
      for (const p of pending.values()) p.reject(err);
      pending.clear();
      // Died while starting: prepareReader decides what happens next.
      if (!started) return reject(err);
      // Died later (a phone short of memory, usually). Reads sent to it would
      // never be answered, so the next one starts a new reader.
      w.terminate();
      if (worker !== w) return;
      worker = null;
      ready = null;
      lastDownload = null;
    };
    w.postMessage({ type: 'load' } satisfies ToWorker);
  });
}

/**
 * Is the reader fetched ahead of time? It is about 31 MB with its Hindi part,
 * so only on a computer that hasn't asked browsers to save data.
 */
export function readerComesEarly(): boolean {
  if (typeof matchMedia !== 'function') return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !conn?.saveData && matchMedia('(pointer: fine)').matches;
}

/**
 * Gets the image reader ready (downloads it the first time). `onDownload`
 * hears how much of it has arrived. Resolves with which reader will be used.
 */
export function prepareReader(onDownload?: DownloadListener): Promise<ReaderKind> {
  if (onDownload) {
    downloadListeners.add(onDownload);
    if (lastDownload) onDownload(...lastDownload);
  }
  ready ??= (async (): Promise<ReaderKind> => {
    if (!hasWasmSimd() || forcedFallback()) {
      const { getTesseract } = await import('./tesseract');
      await getTesseract();
      return 'fallback';
    }
    try {
      await startWorker();
      return 'main';
    } catch (err) {
      worker?.terminate();
      worker = null;
      // Offline: the old reader can't download either, so say so plainly.
      if (!navigator.onLine) throw err;
      // Anything else (a download that failed, an old or unusual browser, too
      // little memory): the old reader, if it can load. If not, the first
      // error is the one worth showing.
      try {
        const { getTesseract } = await import('./tesseract');
        await getTesseract();
      } catch {
        throw err;
      }
      return 'fallback';
    }
  })();
  const p = ready;
  p.catch(() => {
    if (ready === p) ready = null;
  }).finally(() => {
    if (onDownload) downloadListeners.delete(onDownload);
  });
  return p;
}

/** Fetches the Hindi word reader (4 MB) ahead of time. Without this it is fetched by the first page that needs it. */
export async function prepareHindiReader(): Promise<void> {
  if ((await prepareReader()) === 'main') worker?.postMessage({ type: 'load-hindi' } satisfies ToWorker);
}

/**
 * Reads the words in an image. `sparse` asks for a more thorough read (the
 * deeper scan): the main reader also looks at a big image in tiles near
 * full resolution, for small print; Tesseract switches to its "find as much
 * text as possible in no particular order" mode.
 */
export async function recognizeWords(
  canvas: HTMLCanvasElement,
  opts: { sparse?: boolean; onProgress?: (fraction: number) => void } = {},
): Promise<PictureRead> {
  const kind = await prepareReader();
  if (kind === 'fallback' || !worker) {
    const { recognizeWithTesseract } = await import('./tesseract');
    const words = await recognizeWithTesseract(canvas, { sparse: opts.sparse });
    opts.onProgress?.(1);
    return { words, hindiMissing: false };
  }
  const image = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height);
  const id = nextId++;
  const w = worker;
  return new Promise<PictureRead>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress: opts.onProgress });
    w.postMessage({ type: 'read', id, image, thorough: !!opts.sparse } satisfies ToWorker, [image.data.buffer]);
  });
}

/** Stops the reader and frees its memory (it is fetched again if needed). */
export async function terminateOcr() {
  worker?.terminate();
  worker = null;
  ready = null;
  for (const p of pending.values()) p.reject(new DOMException('OCR cancelled', 'AbortError'));
  pending.clear();
  const { terminateTesseract } = await import('./tesseract');
  await terminateTesseract();
}
