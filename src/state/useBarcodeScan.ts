import { useEffect, useState } from 'react';
import { findBarcodesOnPage } from '../detect/barcodes';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo } from '../types/pdf';

export type BarcodeScanState =
  | { status: 'waiting' }
  | { status: 'scanning'; done: number; total: number; found: DetectionCandidate[] }
  | { status: 'done'; found: DetectionCandidate[] }
  | { status: 'error'; found: DetectionCandidate[] };

/**
 * Looks for QR codes and barcodes after the text check finishes, so text
 * suggestions show up first. Each page is rendered and read on this device.
 */
export function useBarcodeScan(proxy: PDFDocumentProxy, pages: PageInfo[], start: boolean): BarcodeScanState {
  const [state, setState] = useState<BarcodeScanState>({ status: 'waiting' });
  useEffect(() => {
    if (!start) return;
    let cancelled = false;
    (async () => {
      const found: DetectionCandidate[] = [];
      let failed = false;
      for (let i = 0; i < pages.length; i++) {
        if (cancelled) return;
        setState({ status: 'scanning', done: i, total: pages.length, found: [...found] });
        try {
          found.push(...(await findBarcodesOnPage(proxy, pages[i])));
        } catch {
          failed = true;
        }
      }
      if (!cancelled) setState(failed && found.length === 0 ? { status: 'error', found } : { status: 'done', found });
    })();
    return () => {
      cancelled = true;
    };
  }, [proxy, pages, start]);
  return state;
}
