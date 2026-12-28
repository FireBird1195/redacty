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
import type { DeepState, Reading } from './types';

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
  deep: { status: 'waiting', look: 0, left: null, again: [], found: 0 },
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

/** Reads text inside images: pages that are scans, and pictures on text pages. */
export async function readImages({ proxy, pages, get, set, signal }: ReadContext): Promise<void> {
  const reading = get();
  if (reading.scan.status !== 'done') return;
  const all = pages();
  const targets: OcrTarget[] = [];
  let areas = 0;
  const { pageText, alsoReadAsPicture } = reading.scan.result;
  pageText.forEach((status, i) => {
    // Pages as turned by the person, so turning a sideways scan upright helps the reader.
    if (status !== 'has-text' || alsoReadAsPicture?.[i]) {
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
  const left = targets.filter((t) => !(t.page.index in reading.ocrWords) || reading.withoutHindi.includes(t.page.index));
  const total = left.length;
  let added = 0;
  try {
    if (total > 0) {
      set({ ocr: { status: 'running', done: 0, total, loadingEngine: true } });
      await prepareReader((loaded, size) => {
        if (!signal.aborted) set({ ocr: { status: 'running', done: 0, total, loadingEngine: true, download: { loaded, total: size } } });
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
      set({ ocr: { status: 'running', done: latest.done, total, loadingEngine: false, within: latest.within, secondsLeft: estimate(), foundSoFar: added } });
    await ocrDetect(proxy, left, {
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
          // The first reading's words are kept, unless that one had no Hindi.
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
      set({ ocr: { status: 'error', message: 'Hindi reader not downloaded', offline: !navigator.onLine, hindiPages: get().withoutHindi } });
      return;
    }
    set({ ocr: { status: 'done', found: get().ocrCandidates.length, areas } });
  } catch (err) {
    if (signal.aborted) return;
    const message = err instanceof Error ? err.message : 'unknown error';
    // A reader that never downloaded can't load offline; say that plainly.
    const offline = !navigator.onLine || /fetch|network|import/i.test(message);
    set({ ocr: { status: 'error', message, offline } });
  }
}

/**
 * The deeper scan reads the same page at these shares of the usual size, one
 * after the other. Reading the same picture twice gives the same answer, so
 * only a page drawn at another size can turn up anything more.
 */
export const DEEP_SIZES = [1, 0.75, 0.88, 0.6];

/**
 * The deeper scan: every page read as a picture, small print too, which
 * catches text in stamps, odd fonts and drawings that the page's own text
 * doesn't have. Pages where it finds something are looked at again, until a
 * look finds nothing new. Anything already listed is skipped.
 *
 * It only ever adds suggestions, page by page, and keeps its place: stopped
 * halfway, it carries on from the next page.
 */
export async function lookDeeper({ proxy, pages, get, set, signal }: ReadContext): Promise<void> {
  const deep = (change: Partial<DeepState>) => set({ deep: { ...get().deep, ...change } });
  if (get().scan.status !== 'done' || get().deep.status === 'done') return;
  deep({ status: 'running', left: get().deep.left ?? pages().map((p) => p.index) });
  try {
    await prepareReader();
    while (!signal.aborted) {
      const { look, left, again } = get().deep;
      if (!left?.length) {
        if (again.length === 0 || look + 1 >= DEEP_SIZES.length) return deep({ status: 'done', left: [], again: [] });
        deep({ look: look + 1, left: again, again: [] });
        continue;
      }
      const page = left[0];
      await ocrDetect(proxy, [{ page: pages()[page] }], {
        deep: true,
        size: DEEP_SIZES[look],
        idPrefix: `deep${look}`,
        signal,
        onPage: (found, _page, words, unsure) => {
          // Hindi that couldn't be read was already said by the first reading, with "Try again".
          takeHindiMissing();
          if (signal.aborted) return;
          const now = get();
          const fresh = withoutDuplicates(found, detected(now).filter((c) => c.category !== 'image'));
          set({
            ...(fresh.length ? { ocrCandidates: [...now.ocrCandidates, ...fresh] } : {}),
            // A page the first reading couldn't make out: use this one if it could.
            ...(!unsure && now.unread.includes(page) && !now.withoutHindi.includes(page)
              ? { unread: mark(now.unread, page, false), ocrWords: { ...now.ocrWords, [page]: words } }
              : {}),
            deep: { ...now.deep, left: now.deep.left?.filter((p) => p !== page) ?? [], again: mark(now.deep.again, page, fresh.length > 0), found: now.deep.found + fresh.length },
          });
        },
      });
    }
  } catch {
    // The checks before this one have said what they could; this was extra.
    if (!signal.aborted) deep({ status: 'failed' });
  }
}

/** Every check that comes before the person can rely on the list, in order. */
export async function readAll(ctx: ReadContext): Promise<void> {
  if (ctx.get().finished) return;
  await readText(ctx);
  if (ctx.signal.aborted) return;
  await readCodes(ctx);
  if (ctx.signal.aborted) return;
  await readImages(ctx);
  if (!ctx.signal.aborted) ctx.set({ finished: true });
}
