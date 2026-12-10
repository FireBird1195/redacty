import { useEffect, useState } from 'react';
import { scanDocument } from '../detect/scan';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { ScanResult } from '../types/detection';

export type ScanState =
  | { status: 'scanning'; done: number; total: number }
  | { status: 'done'; result: ScanResult }
  | { status: 'error' };

/**
 * Runs detection once when a document opens. Stops if the document closes.
 * Everything happens in this tab: text is read from memory and never sent.
 */
export function useScan(proxy: PDFDocumentProxy): ScanState {
  const [state, setState] = useState<ScanState>({ status: 'scanning', done: 0, total: proxy.numPages });
  useEffect(() => {
    const controller = new AbortController();
    scanDocument(proxy, {
      signal: controller.signal,
      onProgress: (done, total) => !controller.signal.aborted && setState({ status: 'scanning', done, total }),
    }).then(
      (result) => !controller.signal.aborted && setState({ status: 'done', result }),
      () => !controller.signal.aborted && setState({ status: 'error' }),
    );
    return () => controller.abort();
  }, [proxy]);
  return state;
}
