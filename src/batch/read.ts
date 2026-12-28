/**
 * Reads one open file with every automatic check: its text, then QR codes and
 * barcodes, then the text inside images. The file on screen and the files
 * waiting in the background go through the same steps. A step that is done is
 * not repeated, so a file put aside halfway carries on from there.
 */
import { findBarcodesOnPage } from '../detect/barcodes';
import { withoutDuplicates } from '../detect/dedupe';
import { ocrDetect, type OcrTarget } from '../detect/ocrScan';
import { scanDocument } from '../detect/scan';
import { prepareReader, takeHindiMissing } from '../ocr/ocr';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { backgroundTurn } from '../state/backgroundGate';
import { scanEveryPage } from '../state/barcodeScan';
import type { PageInfo } from '../types/pdf';
import { detected, readableImages } from './combine';
import type { Reading } from './types';

export interface ReadContext {
  proxy: PDFDocumentProxy;
  /** The pages, turned the way the person turned them (that helps the image reader). */
  pages: () => PageInfo[];
  get: () => Reading;
  set: (change: Partial<Reading>) => void;
  signal: AbortSignal;
}

export const NOT_READ: Reading = {
  scan: { status: 'scanning', done: 0, total: 1 },
  barcodes: { status: 'waiting' },
  ocr: { status: 'idle' },
  ocrCandidates: [],
  ocrWords: {},
  unread: [],
  withoutHindi: [],
  finished: false,
};

export async function readText({ proxy, get, set, signal }: ReadContext): Promise<void> {
  if (get().scan.status !== 'scanning') return;
  set({ scan: { status: 'scanning', done: 0, total: proxy.numPages } });
  try {
    const result = await scanDocument(proxy, {
      signal,
      onProgress: (done, total) => !signal.aborted && set({ scan: { status: 'scanning', done, total } }),
    });
    if (!signal.aborted) set({ scan: { status: 'done', result } });
  } catch {
    if (!signal.aborted) set({ scan: { status: 'error' } });
  }
}

async function readCodes({ proxy, pages, get, set, signal }: ReadContext): Promise<void> {
  const { scan, barcodes } = get();
  if (scan.status !== 'done' || !(barcodes.status === 'waiting' || barcodes.status === 'scanning')) return;
  const list = pages();
  const result = await scanEveryPage(list.length, (i) => findBarcodesOnPage(proxy, list[i]), {
    cancelled: () => signal.aborted,
    waitTurn: backgroundTurn,
    onProgress: (done, found) => set({ barcodes: { status: 'scanning', done, total: list.length, found } }),
  });
  if (result) set({ barcodes: result });
}

/** The list of pages with this one added or taken out, in order. */
const mark = (pages: readonly number[], page: number, on: boolean) => [...pages.filter((p) => p !== page), ...(on ? [page] : [])].sort((a, b) => a - b);

/**
 * Reads text inside images: pages that are scans, and pictures on text pages.
 * `deep` is the "Missed something?" pass: every page, read as a picture, in
 * the engine's sparse mode that suits cards and forms. Anything already
 * listed is skipped.
 */
export async function readImages({ proxy, pages, get, set, signal }: ReadContext, deep = false): Promise<void> {
  const reading = get();
  if (reading.scan.status !== 'done') return;
  const all = pages();
  const targets: OcrTarget[] = [];
  let areas = 0;
  const { pageText, alsoReadAsPicture } = reading.scan.result;
  pageText.forEach((status, i) => {
    // Pages as turned by the person, so turning a sideways scan upright helps the reader.
    if (deep || status !== 'has-text' || alsoReadAsPicture?.[i]) {
      targets.push({ page: all[i] });
      areas++;
    } else {
      const regions = readableImages(reading, i);
      if (regions.length) targets.push({ page: all[i], regions });
      areas += regions.length;
    }
  });
  if (targets.length === 0) return;
  // Put aside halfway earlier: only the pages still to go, and those whose Hindi is still to be read.
  const left = deep ? targets : targets.filter((t) => !(t.page.index in reading.ocrWords) || reading.withoutHindi.includes(t.page.index));
  const total = left.length;
  let added = 0;
  try {
    if (total > 0) {
      set({ ocr: { status: 'running', done: 0, total, loadingEngine: true, deep } });
      await prepareReader((loaded, size) => {
        if (!signal.aborted) set({ ocr: { status: 'running', done: 0, total, loadingEngine: true, deep, download: { loaded, total: size } } });
      });
      if (signal.aborted) return;
    }
    // Each page's finds are shown as soon as it's read, so the person can
    // start reviewing while the rest is read. The estimate of time left is
    // only shown once a page has actually been timed.
    const started = performance.now();
    let latest = { done: 0, within: 0 };
    const estimate = () => {
      const progressed = latest.done + latest.within;
      if (progressed < 0.5) return undefined;
      const elapsed = (performance.now() - started) / 1000;
      return Math.max(1, Math.round((elapsed / progressed) * (total - progressed)));
    };
    const show = () =>
      set({ ocr: { status: 'running', done: latest.done, total, loadingEngine: false, deep, within: latest.within, secondsLeft: estimate(), foundSoFar: added } });
    await ocrDetect(proxy, left, {
      deep,
      signal,
      onProgress: (done, _total, within = 0) => {
        if (signal.aborted) return;
        latest = { done, within };
        show();
      },
      onPage: (found, page, words, unsure) => {
        const missing = takeHindiMissing();
        if (signal.aborted) return;
        // Whole-image suggestions are left out of the comparison: the details
        // found inside an image are what replaces them.
        const now = get();
        // A page read a second time can number its finds the same way; each keeps an id of its own.
        const used = new Set(now.ocrCandidates.map((c) => c.id));
        const fresh = withoutDuplicates(found, detected(now).filter((c) => c.category !== 'image')).map((c) => (used.has(c.id) ? { ...c, id: `${c.id}-again` } : c));
        added += fresh.length;
        set({
          ocrCandidates: fresh.length ? [...now.ocrCandidates, ...fresh] : now.ocrCandidates,
          // A deeper pass reads the page again; the first reading's words are kept, unless that one had no Hindi.
          ocrWords: page in now.ocrWords && !now.withoutHindi.includes(page) ? now.ocrWords : { ...now.ocrWords, [page]: words },
          unread: mark(now.unread, page, unsure || missing),
          withoutHindi: mark(now.withoutHindi, page, missing),
        });
        show();
      },
    });
    if (signal.aborted) return; // a newer pass took over; it reports its own result
    if (get().withoutHindi.length > 0) {
      // What was read stays. "Try again" reads these pages once more.
      set({ ocr: { status: 'error', message: 'Hindi reader not downloaded', offline: !navigator.onLine, deep, hindiPages: get().withoutHindi } });
      return;
    }
    set({ ocr: { status: 'done', found: deep ? added : get().ocrCandidates.length, areas, deep } });
  } catch (err) {
    if (signal.aborted) return;
    const message = err instanceof Error ? err.message : 'unknown error';
    // A reader that never downloaded can't load offline; say that plainly.
    const offline = !navigator.onLine || /fetch|network|import/i.test(message);
    set({ ocr: { status: 'error', message, offline, deep } });
  }
}

/** Every check, in order. */
export async function readAll(ctx: ReadContext): Promise<void> {
  if (ctx.get().finished) return;
  await readText(ctx);
  if (ctx.signal.aborted) return;
  await readCodes(ctx);
  if (ctx.signal.aborted) return;
  await readImages(ctx);
  if (!ctx.signal.aborted) ctx.set({ finished: true });
}
