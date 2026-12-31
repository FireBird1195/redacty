import { toUnrotatedRect, toDisplayedRect } from '../geometry/coords';
import { recognizeWords, type OcrWord, type PictureRead } from '../ocr/ocr';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { TextRun } from '../pdf/text';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo, Rotation } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';
import { detectOnPage } from './match';
import { prepareForOcr } from '../ocr/prepare';
import { isClearlyBetter, isUnreadable, turnedCopy, turnsToTry } from '../ocr/wayUp';
import { extractPageText } from '../pdf/text';
import { pageWords, type SelectableWord } from '../geometry/textSelect';
import { backgroundTurn } from '../state/backgroundGate';

type Viewport = { convertToViewportPoint: (x: number, y: number) => number[] };

/** Paints over every piece of the page's own text, with a little margin, in white. */
async function paintOutPageText(doc: PDFDocumentProxy, pageIndex: number, ctx: CanvasRenderingContext2D, viewport: Viewport) {
  const { runs } = await extractPageText(doc, pageIndex);
  ctx.fillStyle = '#fff';
  for (const run of runs) {
    if (!run.str.trim()) continue;
    const [x1, y1] = viewport.convertToViewportPoint(run.box.left, run.box.bottom);
    const [x2, y2] = viewport.convertToViewportPoint(run.box.right, run.box.top);
    const pad = 2;
    ctx.fillRect(Math.min(x1, x2) - pad, Math.min(y1, y2) - pad, Math.abs(x2 - x1) + 2 * pad, Math.abs(y2 - y1) + 2 * pad);
  }
}

/** OCR works best around 300 DPI; we cap the image size to protect memory. */
const OCR_DPI = 300;
const OCR_MAX_SIDE = 4000;
/**
 * Phones get a smaller cap. A 4000-pixel page is about 60 MB of pixels, and
 * with the copies OCR makes, a phone browser can run out of memory and reload
 * the tab (which looks like being thrown back to the start).
 */
const OCR_MAX_SIDE_LOW_MEMORY = 2600;

function maxSide(): number {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return phone || (memory !== undefined && memory <= 4) ? OCR_MAX_SIDE_LOW_MEMORY : OCR_MAX_SIDE;
}

/**
 * Converts OCR words (pixel boxes in an image of the displayed page) into the
 * same TextRun shape that PDF text uses, so the SAME detection rules run on
 * both. We pretend the image is a "page" with y pointing up, which is what
 * the rules' coordinate helper expects.
 */
export function wordsToRuns(words: OcrWord[], imageHeight: number, offsetX = 0, offsetY = 0): TextRun[] {
  return words.map((w) => ({
    str: w.text,
    box: { left: w.x0 + offsetX, right: w.x1 + offsetX, bottom: imageHeight - (w.y1 + offsetY), top: imageHeight - (w.y0 + offsetY) },
    size: Math.max(1, w.y1 - w.y0),
    hasEOL: w.endOfLine,
    isWord: true,
  }));
}

export interface OcrTarget {
  page: PageInfo;
  /** Areas to read, in stored page fractions. Undefined = the whole page. */
  regions?: NormalizedRect[];
}

/** Reads one picture. The words come back in the picture's own pixels. */
async function readPicture(picture: HTMLCanvasElement, sparse?: boolean, onProgress?: (f: number) => void): Promise<PictureRead> {
  const prepared = prepareForOcr(picture);
  try {
    const { words, hindiMissing } = await recognizeWords(prepared.canvas, { sparse, onProgress });
    // Back to the picture's own pixels if it was enlarged or straightened.
    return { words: words.map((w) => ({ ...w, ...prepared.toSource(w) })), hindiMissing };
  } finally {
    if (prepared.canvas !== picture) letGo(prepared.canvas);
  }
}

/** Reads a picture the right way up: if it reads badly, the other ways up are tried too. */
async function readUpright(picture: HTMLCanvasElement, opts: { sparse?: boolean; onProgress?: (f: number) => void; signal?: AbortSignal }) {
  const first = await readPicture(picture, opts.sparse, opts.onProgress);
  let hindiMissing = first.hindiMissing;
  let best = { words: first.words, turn: 0 as Rotation, width: picture.width, height: picture.height };
  for (const turn of turnsToTry(best.words)) {
    if (opts.signal?.aborted) break;
    const turned = turnedCopy(picture, turn);
    try {
      const { words, hindiMissing: missing } = await readPicture(turned, opts.sparse);
      hindiMissing ||= missing;
      if (isClearlyBetter(words, best.words)) best = { words, turn, width: turned.width, height: turned.height };
    } finally {
      letGo(turned);
    }
  }
  return { ...best, hindiMissing };
}

/** Gives a canvas's memory back at once (phones run out otherwise). */
function letGo(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Renders each target page, reads it with OCR (whole page, or just its image
 * areas), and runs the normal detection rules on the result.
 */
export async function ocrDetect(
  doc: PDFDocumentProxy,
  targets: OcrTarget[],
  opts: {
    signal?: AbortSignal;
    /** `within`: how far into page `done` (0-1), for a bar that moves while a page is read. */
    onProgress?: (done: number, total: number, within?: number) => void;
    /** Each page's finds and words as soon as that page is read, so they can be shown right away. */
    onPage?: (found: DetectionCandidate[], page: number, words: SelectableWord[], /** There is writing the reader couldn't make out. */ unsure: boolean, /** Some of it is Hindi, and the Hindi reader didn't download. */ hindiMissing: boolean) => void;
    /** Look harder: small print too, and text the reader finds in no particular order. */
    deep?: boolean;
    /** Draw the page at this share of the usual size. The reader makes out different things at different sizes. */
    size?: number;
    /** Starts the ids of what is found, so two looks at a page never share one. */
    idPrefix?: string;
  } = {},
): Promise<DetectionCandidate[]> {
  const out: DetectionCandidate[] = [];
  for (let t = 0; t < targets.length; t++) {
    await backgroundTurn();
    if (opts.signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
    opts.onProgress?.(t, targets.length);
    const { page, regions } = targets[t];
    const sideways = page.rotation === 90 || page.rotation === 270;
    const [wPt, hPt] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
    const scale = Math.min(OCR_DPI / 72, maxSide() / Math.max(wPt, hPt)) * (opts.size ?? 1);

    const pdfPage = await doc.getPage(page.index + 1);
    const canvas = document.createElement('canvas');
    try {
      const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS }).promise;

      // On a page with real text, only what is inside the pictures is new.
      // Text written over a picture (labels on a coloured panel, a form typed
      // onto a scan) is already read from the page, so it is painted out
      // first: reading it again would suggest the same detail twice.
      if (regions && !opts.deep) await paintOutPageText(doc, page.index, ctx, viewport);

      const W = canvas.width;
      const H = canvas.height;
      const areas = (regions ?? [{ x: 0, y: 0, width: 1, height: 1 }]).map((r) => toDisplayedRect(r, page.rotation));
      const runs: TextRun[] = [];
      const pageFound: DetectionCandidate[] = [];
      const words: SelectableWord[] = [];
      let unsure = false;
      let hindiMissing = false;
      const idPrefix = opts.idPrefix ?? 'ocr';
      /** Runs the rules on text whose places are in `view`, and puts what they find where it is on the stored page. */
      const check = (text: TextRun[], width: number, height: number, prefix: string, toPage: (r: NormalizedRect) => NormalizedRect) => {
        const view: [number, number, number, number] = [0, 0, width, height];
        const place = (r: NormalizedRect) => toUnrotatedRect(toPage(r), page.rotation);
        for (const c of detectOnPage(text, view, page.index, prefix)) pageFound.push({ ...c, rects: c.rects.map(place), fromImage: true });
        const from = words.length ? words[words.length - 1].line + 1 : 0;
        for (const w of pageWords(text, view)) words.push({ ...w, line: from + w.line, rect: place(w.rect) });
      };
      for (let ai = 0; ai < areas.length; ai++) {
        const a = areas[ai];
        if (opts.signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
        const sx = Math.max(0, Math.floor(a.x * W));
        const sy = Math.max(0, Math.floor(a.y * H));
        const sw = Math.min(W - sx, Math.ceil(a.width * W));
        const sh = Math.min(H - sy, Math.ceil(a.height * H));
        if (sw < 20 || sh < 20) continue;
        // The whole page is read as it is; only smaller areas are copied out.
        const whole = sx === 0 && sy === 0 && sw === W && sh === H;
        const crop = whole ? canvas : document.createElement('canvas');
        if (!whole) {
          crop.width = sw;
          crop.height = sh;
          crop.getContext('2d')!.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        }
        try {
          const read = await readUpright(crop, { sparse: opts.deep, signal: opts.signal, onProgress: (f) => opts.onProgress?.(t, targets.length, (ai + f) / areas.length) });
          unsure ||= isUnreadable(read.words);
          hindiMissing ||= read.hindiMissing;
          if (read.turn === 0) {
            runs.push(...wordsToRuns(read.words, H, sx, sy));
            if (runs.length) runs[runs.length - 1].hasEOL = true;
          } else {
            // Turned: its lines run another way than the page's, so it is checked on its own.
            check(wordsToRuns(read.words, read.height), read.width, read.height, `${idPrefix}-turned${ai}`, (r) => {
              const c = toUnrotatedRect(r, read.turn);
              return { x: (sx + c.x * sw) / W, y: (sy + c.y * sh) / H, width: (c.width * sw) / W, height: (c.height * sh) / H };
            });
          }
        } finally {
          if (!whole) letGo(crop);
        }
      }
      check(runs, W, H, idPrefix, (r) => r);
      out.push(...pageFound);
      if (!opts.signal?.aborted) opts.onPage?.(pageFound, page.index, words, unsure, hindiMissing);
    } finally {
      letGo(canvas);
      pdfPage.cleanup();
    }
  }
  opts.onProgress?.(targets.length, targets.length);
  return out;
}
