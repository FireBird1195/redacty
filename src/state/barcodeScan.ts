import type { DetectionCandidate } from '../types/detection';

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
