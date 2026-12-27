/**
 * The fallback image reader: Tesseract, compiled to WebAssembly, used only on
 * browsers that can't run the main reader (see ocr.ts), such as iPhones on
 * iOS 16.3 or older, whose WebAssembly lacks the vector maths it needs.
 *
 * Its files (about 7 MB) are served from Redacty's own site, fetched only
 * when needed. Nothing is cached in browser storage (cacheMethod: 'none'),
 * and no image leaves the device.
 */
import type { OcrWord } from './ocr';

type TesseractWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;

let workerPromise: Promise<TesseractWorker> | null = null;

function assetUrl(path: string) {
  return new URL(`ocr/${path}`, document.baseURI).href;
}

export function getTesseract(onProgress?: (p: number) => void): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      // Loaded on demand, so users who never need OCR never download it.
      const { createWorker, OEM } = await import('tesseract.js');
      return createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: assetUrl('worker.min.js'),
        corePath: assetUrl('core'),
        langPath: assetUrl('lang'),
        cacheMethod: 'none',
        workerBlobURL: false,
        gzip: true,
        logger: (m) => {
          if (m.status === 'loading language traineddata' || m.status === 'loading tesseract core') onProgress?.(m.progress);
        },
      });
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

export async function terminateTesseract() {
  const w = workerPromise;
  workerPromise = null;
  if (w) await (await w).terminate();
}

/**
 * Reads the words in an image. `sparse` switches the engine to "find as much
 * text as possible in no particular order" (page segmentation mode 11), which
 * suits ID cards, forms and stamps better than its default column layout.
 */
// One engine is shared, and its reading mode is a setting on the engine, so
// jobs run one after another: a new file's pass can never pick up the mode
// of a pass that is still finishing.
let queue: Promise<unknown> = Promise.resolve();

export function recognizeWithTesseract(canvas: HTMLCanvasElement, opts: { sparse?: boolean } = {}): Promise<OcrWord[]> {
  const job = queue.then(() => recognizeNow(canvas, opts));
  queue = job.catch(() => undefined);
  return job;
}

async function recognizeNow(canvas: HTMLCanvasElement, opts: { sparse?: boolean }): Promise<OcrWord[]> {
  const worker = await getTesseract();
  await worker.setParameters({ tessedit_pageseg_mode: (opts.sparse ? '11' : '3') as never });
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
  const words: OcrWord[] = [];
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        line.words.forEach((w, i) => {
          if (!w.text.trim()) return;
          words.push({
            text: w.text,
            x0: w.bbox.x0,
            y0: w.bbox.y0,
            x1: w.bbox.x1,
            y1: w.bbox.y1,
            endOfLine: i === line.words.length - 1,
            confidence: w.confidence / 100, // 0 to 1, like the main reader's
          });
        });
      }
    }
  }
  return words;
}
