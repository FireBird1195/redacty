import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenedPdf } from '../pdf/load';
import { validateFileSize } from '../pdf/validate';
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
  | { status: 'ready'; doc: OpenedPdf }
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

  const attempt = useCallback(async (bytes: Uint8Array, fileName: string, controller: AbortController, password?: string) => {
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
      setState({ status: 'ready', doc });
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
    async (file: File) => {
      // Loading shows at once, and picking another file or closing while this
      // one is still being read cancels it.
      // A new file replaces any password-protected one still waiting for its password.
      pending.current = null;
      const controller = begin(file.name);
      try {
        // Check the size before reading, so a huge file is never loaded.
        validateFileSize(file.size);
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (controller.signal.aborted) return;
        await attempt(bytes, file.name, controller);
      } catch (err) {
        if (controller.signal.aborted) return;
        const kind = err instanceof LoadError ? err.kind : 'unknown';
        setState({ status: 'error', fileName: file.name, kind });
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
