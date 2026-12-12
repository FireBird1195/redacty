import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenedPdf } from '../pdf/load';
import { validateFileSize } from '../pdf/validate';
import { isImageKind, pdfNameFor, sniffKind } from '../pdf/sniff';
import { MAX_PAGES } from '../lib/limits';
import { rememberEnabled } from './rememberBoxes';
import { LoadError, type LoadErrorKind } from '../types/pdf';

/**
 * The document lifecycle as a small state machine:
 *
 *   idle -> loading -> ready
 *                   -> needs-password -> loading -> ...
 *                   -> error
 *
 * Privacy note: the file's bytes live only in this hook's memory. Choosing a
 * new file or closing the document drops every reference and tells PDF.js to
 * free its worker memory. Nothing is written to localStorage, IndexedDB or
 * cookies.
 */
export type DocumentState =
  | { status: 'idle' }
  | { status: 'loading'; fileName: string }
  | { status: 'needs-password'; fileName: string; incorrect: boolean }
  /** convertedFrom: the file was a photo or Word file, made into a PDF on this device. */
  | { status: 'ready'; doc: OpenedPdf; convertedFrom?: 'photo' | 'word' }
  | { status: 'error'; fileName: string; kind: LoadErrorKind };

export function useDocument() {
  const [state, setState] = useState<DocumentState>({ status: 'idle' });
  const pending = useRef<{ bytes: Uint8Array; fileName: string } | null>(null);
  const current = useRef<OpenedPdf | null>(null);
  const abort = useRef<AbortController | null>(null);

  const release = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    const doc = current.current;
    current.current = null;
    if (doc) void doc.close();
  }, []);

  /** Starts a new open operation and cancels any earlier one, so a slow earlier file can never win. */
  const begin = useCallback((fileName: string) => {
    release();
    const controller = new AbortController();
    abort.current = controller;
    setState({ status: 'loading', fileName });
    return controller;
  }, [release]);

  const attempt = useCallback(async (bytes: Uint8Array, fileName: string, controller: AbortController, password?: string, convertedFrom?: 'photo' | 'word') => {
    try {
      // The PDF engine is downloaded on first use, so the start screen is quick.
      const { openPdf } = await import('../pdf/load');
      const doc = await openPdf(bytes, { fileName, password, signal: controller.signal, fingerprint: rememberEnabled() });
      if (controller.signal.aborted) {
        void doc.close();
        return;
      }
      pending.current = null;
      current.current = doc;
      setState({ status: 'ready', doc, ...(convertedFrom ? { convertedFrom } : {}) });
    } catch (err) {
      if (controller.signal.aborted) return;
      const kind = err instanceof LoadError ? err.kind : 'unknown';
      if (kind === 'password-required' || kind === 'password-incorrect') {
        pending.current = { bytes, fileName };
        setState({ status: 'needs-password', fileName, incorrect: kind === 'password-incorrect' });
      } else {
        pending.current = null;
        setState({ status: 'error', fileName, kind });
      }
    }
  }, []);

  const openFile = useCallback(
    async (input: File | File[]) => {
      const files = Array.isArray(input) ? input : [input];
      if (files.length === 0) return;
      const first = files[0];
      // Loading shows at once, and picking another file or closing while this
      // one is still being read cancels it.
      // A new file replaces any password-protected one still waiting for its password.
      pending.current = null;
      const controller = begin(first.name);
      try {
        // Check the size before reading, so a huge file is never loaded.
        for (const f of files) validateFileSize(f.size);
        if (files.length > MAX_PAGES) throw new LoadError('too-many-pages');
        const read = [];
        for (const f of files) {
          const bytes = new Uint8Array(await f.arrayBuffer());
          if (controller.signal.aborted) return;
          read.push({ bytes, kind: sniffKind(bytes, f.name) });
        }
        if (read.length === 1 && read[0].kind === 'docx') {
          // Word: laid out and made into a PDF here on the device.
          const { docxToPdf } = await import('../pdf/fromDocx');
          let pdf: Uint8Array;
          try {
            pdf = await docxToPdf(read[0].bytes, controller.signal);
          } catch (err) {
            if (err instanceof LoadError && err.kind === 'cancelled') throw err;
            throw new LoadError('docx-unreadable', err instanceof Error ? err.message : String(err));
          }
          if (controller.signal.aborted) return;
          await attempt(pdf, pdfNameFor(first.name), controller, undefined, 'word');
          return;
        }
        if (read.length === 1 && read[0].kind !== 'unknown' && !isImageKind(read[0].kind)) {
          // A PDF (or a file that isn't a picture): the PDF reader decides.
          await attempt(read[0].bytes, first.name, controller);
          return;
        }
        if (!read.every((r) => isImageKind(r.kind))) {
          throw new LoadError(read.length > 1 ? 'mixed-files' : 'not-pdf');
        }
        // Photos: made into a PDF here on the device, a page each.
        const { imagesToPdf } = await import('../pdf/fromImages');
        let pdf: Uint8Array;
        try {
          pdf = await imagesToPdf(read, controller.signal);
        } catch (err) {
          if (err instanceof LoadError && err.kind === 'cancelled') throw err;
          throw new LoadError('image-unreadable', err instanceof Error ? err.message : String(err));
        }
        read.length = 0;
        if (controller.signal.aborted) return;
        await attempt(pdf, pdfNameFor(first.name), controller, undefined, 'photo');
      } catch (err) {
        if (controller.signal.aborted) return;
        const kind = err instanceof LoadError ? err.kind : 'unknown';
        setState({ status: 'error', fileName: first.name, kind });
      }
    },
    [attempt, begin],
  );

  const submitPassword = useCallback(
    (password: string) => {
      const p = pending.current;
      if (p) void attempt(p.bytes, p.fileName, begin(p.fileName), password);
    },
    [attempt, begin],
  );

  const reset = useCallback(() => {
    release();
    pending.current = null;
    setState({ status: 'idle' });
  }, [release]);

  // Free everything if the component unmounts (e.g. tab navigation in tests).
  useEffect(() => release, [release]);

  return { state, openFile, submitPassword, reset };
}
