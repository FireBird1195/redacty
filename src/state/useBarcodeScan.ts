import { useEffect, useState } from 'react';
import { findBarcodesOnPage } from '../detect/barcodes';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo } from '../types/pdf';

export type BarcodeScanState =
  | { status: 'waiting' }
  | { status: 'scanning'; done: number; total: number; found: DetectionCandidate[] }
  /** failedPages: 0-based indexes of pages that couldn't be checked. Never reported as a clean scan. */
  | { status: 'done'; found: DetectionCandidate[]; failedPages: number[] }
  | { status: 'error'; found: DetectionCandidate[]; failedPages: number[] };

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
      const failedPages: number[] = [];
      for (let i = 0; i < pages.length; i++) {
        if (cancelled) return;
        setState({ status: 'scanning', done: i, total: pages.length, found: [...found] });
        try {
          found.push(...(await findBarcodesOnPage(proxy, pages[i])));
        } catch {
          failedPages.push(i);
        }
      }
      if (cancelled) return;
      setState({ status: failedPages.length === pages.length ? 'error' : 'done', found, failedPages });
    })();
    return () => {
      cancelled = true;
    };
  }, [proxy, pages, start]);
  return state;
}
