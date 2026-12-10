import { useEffect, useState } from 'react';
import { scanDocument } from '../detect/scan';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { ScanResult } from '../types/detection';

export type ScanState =
  | { status: 'scanning'; done: number; total: number }
  | { status: 'done'; result: ScanResult }
  | { status: 'error' };

/**
 * Runs detection when a document opens, and again each time `run` changes
 * ("Scan again"). Stops if the document closes.
 * Everything happens in this tab: text is read from memory and never sent.
 */
export function useScan(proxy: PDFDocumentProxy, run = 0): ScanState {
  // Results are tagged with the run they belong to, so a new run shows
  // "scanning" straight away instead of the previous run's results.
  const [state, setState] = useState<{ run: number; scan: ScanState } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const set = (scan: ScanState) => !controller.signal.aborted && setState({ run, scan });
    scanDocument(proxy, {
      signal: controller.signal,
      onProgress: (done, total) => set({ status: 'scanning', done, total }),
    }).then(
      (result) => set({ status: 'done', result }),
      () => set({ status: 'error' }),
    );
    return () => controller.abort();
  }, [proxy, run]);
  return state && state.run === run ? state.scan : { status: 'scanning', done: 0, total: proxy.numPages };
}
