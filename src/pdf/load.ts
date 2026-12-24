/**
 * Opens a file with PDF.js after basic checks (size, real PDF header, page
 * limit), handles passwords, and returns each page's size and rotation.
 * The bytes stay in memory only.
 */
import { MAX_PAGES } from '../lib/limits';
import { newId } from '../lib/newId';
import { LoadError, type LoadedDocument, type PageInfo, type Rotation } from '../types/pdf';
import { documentOptions, pdfjs, type PDFDocumentProxy } from './pdfjs';
import { validatePdfBytes } from './validate';

export interface OpenedPdf {
  info: LoadedDocument;
  /** Live PDF.js handle. Call close() when finished to release memory. */
  proxy: PDFDocumentProxy;
  close: () => Promise<void>;
}

export interface OpenPdfOptions {
  fileName: string;
  password?: string;
  maxPages?: number;
  /**
   * Overrides the 50 MB limit, which is for files people open. A finished
   * export is reopened with no limit here: it is all page images, so it can be
   * far bigger than the original, and the export's own memory budget caps it.
   */
  maxBytes?: number;
  signal?: AbortSignal;
  /** Work out the file's fingerprint (opt-in). Only "Remember my boxes" needs it. */
  fingerprint?: boolean;
}

function normaliseRotation(rotate: number): Rotation {
  const r = ((rotate % 360) + 360) % 360;
  return (r === 90 || r === 180 || r === 270 ? r : 0) as Rotation;
}

/**
 * Turns PDF.js's error types into our own small set of error kinds.
 * PDF.js signals password problems with a PasswordException whose code says
 * whether a password is needed or the one given was wrong.
 */
function toLoadError(err: unknown): LoadError {
  if (err instanceof LoadError) return err;
  const e = err as { name?: string; code?: number };
  if (e?.name === 'PasswordException') {
    return new LoadError(
      e.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? 'password-incorrect' : 'password-required',
    );
  }
  if (e?.name === 'InvalidPDFException' || e?.name === 'FormatError') return new LoadError('corrupt');
  return new LoadError('unknown', err instanceof Error ? err.message : String(err));
}

/**
 * Opens a PDF entirely in memory. Nothing here touches the network:
 * the bytes come from the user's File, and PDF.js reads them in a worker.
 */
export async function openPdf(bytes: Uint8Array, options: OpenPdfOptions): Promise<OpenedPdf> {
  validatePdfBytes(bytes, options.maxBytes);
  if (options.signal?.aborted) throw new LoadError('cancelled');

  // PDF.js transfers the buffer to its worker (which empties ours), so we
  // give it a copy. The caller keeps the original for a password retry and,
  // later, for export.
  const task = pdfjs.getDocument(documentOptions(bytes.slice(), options.password));
  const onAbort = () => void task.destroy();
  options.signal?.addEventListener('abort', onAbort, { once: true });

  let proxy: PDFDocumentProxy;
  try {
    proxy = await task.promise;
  } catch (err) {
    await task.destroy();
    if (options.signal?.aborted) throw new LoadError('cancelled');
    throw toLoadError(err);
  } finally {
    options.signal?.removeEventListener('abort', onAbort);
  }

  const close = () => task.destroy();

  try {
    const maxPages = options.maxPages ?? MAX_PAGES;
    if (proxy.numPages > maxPages) throw new LoadError('too-many-pages');

    const pages: PageInfo[] = [];
    for (let i = 1; i <= proxy.numPages; i++) {
      if (options.signal?.aborted) throw new LoadError('cancelled');
      const page = await proxy.getPage(i);
      // view = [x1, y1, x2, y2] of the visible page area (the CropBox),
      // in unrotated PDF points.
      const [x1, y1, x2, y2] = page.view;
      pages.push({
        index: i - 1,
        widthPt: Math.abs(x2 - x1),
        heightPt: Math.abs(y2 - y1),
        rotation: normaliseRotation(page.rotate),
      });
      page.cleanup();
    }

    return {
      info: {
        id: newId(),
        fingerprint: options.fingerprint === true ? await fingerprintOf(bytes) : undefined,
        fileName: options.fileName,
        fileSizeBytes: bytes.length,
        pageCount: proxy.numPages,
        pages,
      },
      proxy,
      close,
    };
  } catch (err) {
    await close();
    throw toLoadError(err);
  }
}

export { describeLoadError } from './loadErrors';

/**
 * SHA-256 of the file, used only to recognise the same file again on this
 * device if the user turned on "Remember my boxes". Never sent anywhere.
 * Returns undefined where the browser has no Web Crypto (non-HTTPS pages).
 */
export async function fingerprintOf(bytes: Uint8Array): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined;
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
