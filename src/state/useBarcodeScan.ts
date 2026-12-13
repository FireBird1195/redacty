import { useEffect, useState } from 'react';
import { findBarcodesOnPage } from '../detect/barcodes';
import { backgroundTurn } from './backgroundGate';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo } from '../types/pdf';

/**
 * done: every page checked. partial: some pages couldn't be checked (named in
 * failedPages, 0-based) and the rest were. error: no page could be checked.
 * A scan with any failed page is never reported as done.
 */
export type BarcodeScanState =
  | { status: 'waiting' }
  | { status: 'scanning'; done: number; total: number; found: DetectionCandidate[] }
  | { status: 'done'; found: DetectionCandidate[] }
  | { status: 'partial'; found: DetectionCandidate[]; failedPages: number[] }
  | { status: 'error'; found: DetectionCandidate[]; failedPages: number[] };

export type BarcodeScanResult = Extract<BarcodeScanState, { status: 'done' | 'partial' | 'error' }>;

/** Checks each page in turn; a page that fails is recorded and the rest still run. Returns null if cancelled. */
export async function scanEveryPage(
  total: number,
  scanPage: (i: number) => Promise<DetectionCandidate[]>,
  opts: { cancelled?: () => boolean; onProgress?: (done: number, found: DetectionCandidate[]) => void; waitTurn?: () => Promise<void> } = {},
): Promise<BarcodeScanResult | null> {
  const found: DetectionCandidate[] = [];
  const failedPages: number[] = [];
  for (let i = 0; i < total; i++) {
    await opts.waitTurn?.();
    if (opts.cancelled?.()) return null;
    opts.onProgress?.(i, [...found]);
    try {
      found.push(...(await scanPage(i)));
    } catch {
      failedPages.push(i);
    }
  }
  if (opts.cancelled?.()) return null;
  if (failedPages.length === 0) return { status: 'done', found };
  return { status: failedPages.length === total ? 'error' : 'partial', found, failedPages };
}

/**
 * Looks for QR codes and barcodes after the text check finishes, so text
 * suggestions show up first. Each page is rendered and read on this device.
 */
export function useBarcodeScan(proxy: PDFDocumentProxy, pages: PageInfo[], start: boolean): BarcodeScanState {
  const [state, setState] = useState<BarcodeScanState>({ status: 'waiting' });
  useEffect(() => {
    if (!start) return;
    let cancelled = false;
    void scanEveryPage(pages.length, (i) => findBarcodesOnPage(proxy, pages[i]), {
      cancelled: () => cancelled,
      waitTurn: backgroundTurn,
      onProgress: (done, found) => setState({ status: 'scanning', done, total: pages.length, found }),
    }).then((result) => {
      if (result) setState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [proxy, pages, start]);
  return state;
}
