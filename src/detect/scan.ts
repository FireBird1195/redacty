import { extractPageText } from '../pdf/text';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { DetectionCandidate, PageTextStatus, ScanResult } from '../types/detection';
import { detectOnPage } from './match';
import { looksLikeNoText } from './normalize';
import { findImageRegions } from '../pdf/images';
import type { NormalizedRect } from '../types/redaction';

/**
 * Scans every page, one at a time, entirely in this browser tab.
 * Page-by-page keeps memory flat and lets us report progress and stop early.
 */
export async function scanDocument(
  doc: PDFDocumentProxy,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<ScanResult> {
  const candidates: DetectionCandidate[] = [];
  const pageText: PageTextStatus[] = [];
  const imageRegions: NormalizedRect[][] = [];
  for (let i = 0; i < doc.numPages; i++) {
    if (options.signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    try {
      const { runs, view } = await extractPageText(doc, i);
      if (looksLikeNoText(runs)) pageText.push('no-text');
      else {
        pageText.push('has-text');
        candidates.push(...detectOnPage(runs, view, i));
      }
    } catch {
      pageText.push('error');
    }
    try {
      imageRegions.push(await findImageRegions(doc, i));
    } catch {
      imageRegions.push([]);
    }
    options.onProgress?.(i + 1, doc.numPages);
  }
  return { candidates, pageText, imageRegions };
}

/** Human-readable list like "1, 3 and 5". */
export function listPages(pages: number[]): string {
  const n = pages.map((p) => String(p + 1));
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
