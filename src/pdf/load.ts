import { MAX_PAGES } from '../lib/limits';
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
  signal?: AbortSignal;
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
  validatePdfBytes(bytes);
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
        id: crypto.randomUUID(),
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

/** Plain-English messages for every load error. Shown directly in the UI. */
export function describeLoadError(kind: LoadError['kind']): { title: string; detail: string } {
  switch (kind) {
    case 'empty-file':
      return { title: 'This file is empty', detail: 'Choose a PDF that has content in it.' };
    case 'too-large':
      return {
        title: 'This file is too large',
        detail: 'Redacty supports PDFs up to 50 MB, so your browser does not run out of memory.',
      };
    case 'not-pdf':
      return {
        title: "This doesn't look like a PDF",
        detail: 'The file does not start like a PDF. If it is a Word file or an image, save it as PDF first.',
      };
    case 'too-many-pages':
      return { title: 'Too many pages', detail: 'Redacty supports up to 100 pages. Split the PDF and try again.' };
    case 'password-required':
      return { title: 'This PDF is password-protected', detail: 'Enter its password to open it. The password stays on your device.' };
    case 'password-incorrect':
      return { title: 'That password is incorrect', detail: 'Check the password and try again.' };
    case 'corrupt':
      return { title: "This PDF can't be read", detail: 'The file may be damaged or incomplete. Try re-saving it from the original app.' };
    case 'cancelled':
      return { title: 'Cancelled', detail: 'Loading was cancelled.' };
    default:
      return { title: 'Something went wrong opening this PDF', detail: 'Try again, or try a different file.' };
  }
}
