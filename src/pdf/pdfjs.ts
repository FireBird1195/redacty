/**
 * The single place where PDF.js is configured.
 *
 * We use the "legacy" build because it includes polyfills for slightly older
 * browsers (older Android phones, Samsung Internet), which matters for a tool
 * meant for everyone. The cost is a somewhat larger download.
 */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { DocumentInitParameters } from 'pdfjs-dist/types/src/display/api';

// In the browser, parsing runs in a Web Worker: a background thread, so a huge
// or hostile PDF cannot freeze the page. The worker file is bundled by Vite and
// served from our own origin (no CDN).
if (typeof window !== 'undefined') {
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
}

/** Absolute URL to a folder under public/pdfjs/, served from our own origin. */
function assetUrl(folder: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return new URL(`pdfjs/${folder}/`, document.baseURI).href;
}

/**
 * Options applied to every document we open. Security-relevant choices:
 * - All asset URLs point at our own origin, never a CDN.
 * - enableXfa is off: XFA forms are a legacy, complex format we don't need.
 * - stopAtErrors is off so slightly damaged but readable PDFs still open; truly
 *   broken files still fail, and we show that clearly.
 */
export function documentOptions(data: Uint8Array, password?: string): DocumentInitParameters {
  return {
    data,
    password,
    worker: getSharedWorker(),
    cMapUrl: assetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('standard_fonts'),
    wasmUrl: assetUrl('wasm'),
    iccUrl: assetUrl('iccs'),
    enableXfa: false,
    useSystemFonts: false,
  };
}

/**
 * One long-lived worker shared by every document.
 * Without this, PDF.js starts a new worker per document and shuts it down when
 * the document closes, which means re-downloading the worker script for every
 * file. Keeping one worker makes opening a second file faster and lets it work
 * offline once the first file has been opened.
 */
let sharedWorker: InstanceType<typeof pdfjs.PDFWorker> | null = null;
export function getSharedWorker(): InstanceType<typeof pdfjs.PDFWorker> | undefined {
  if (typeof window === 'undefined') return undefined; // Node tests use PDF.js's built-in fallback
  if (!sharedWorker || sharedWorker.destroyed) sharedWorker = new pdfjs.PDFWorker();
  return sharedWorker;
}

export { pdfjs };
export type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
