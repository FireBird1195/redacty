import { extractPageText } from '../pdf/text';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { DetectionCandidate, PageTextStatus, ScanResult } from '../types/detection';
import { detectOnPage } from './match';
import { looksLikeNoText } from './normalize';
import { findImageRegions } from '../pdf/images';
import type { NormalizedRect } from '../types/redaction';
import { pdfRectToNormalized } from '../geometry/coords';
import type { TextRun } from '../pdf/text';
import { pageWords, type SelectableWord } from '../geometry/textSelect';
import { LAYOUT_PAGES } from '../lib/limits';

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
  const textOverImage: boolean[][] = [];
  const words: SelectableWord[][] = [];
  for (let i = 0; i < doc.numPages; i++) {
    if (options.signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    let text: { runs: TextRun[]; view: [number, number, number, number] } | null = null;
    try {
      text = await extractPageText(doc, i);
      if (looksLikeNoText(text.runs)) pageText.push('no-text');
      else {
        pageText.push('has-text');
        candidates.push(...detectOnPage(text.runs, text.view, i));
      }
    } catch {
      pageText.push('error');
    }
    if (i < LAYOUT_PAGES) words.push(text ? pageWords(text.runs, text.view) : []);
    let regions: NormalizedRect[] = [];
    try {
      regions = await findImageRegions(doc, i);
    } catch {
      regions = [];
    }
    imageRegions.push(regions);
    textOverImage.push(regions.map((r) => (text ? hasTextOver(r, text.runs, text.view) : false)));
    options.onProgress?.(i + 1, doc.numPages);
    if (options.signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
  }
  return { candidates, pageText, imageRegions, textOverImage, words };
}

/**
 * An image with real text written over it (two or more pieces of text whose
 * middles sit on it) is a background: a coloured panel, a letterhead, a form
 * the text was typed onto. It isn't a photo to suggest, and the text on it is
 * already read from the page itself.
 */
export function hasTextOver(region: NormalizedRect, runs: TextRun[], view: [number, number, number, number]): boolean {
  let n = 0;
  for (const run of runs) {
    if (!run.str.trim()) continue;
    const r = pdfRectToNormalized(run.box, view);
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    if (cx > region.x && cx < region.x + region.width && cy > region.y && cy < region.y + region.height && ++n >= 2) return true;
  }
  return false;
}

/** Human-readable list like "1, 3 and 5". */
export function listPages(pages: number[]): string {
  const n = pages.map((p) => String(p + 1));
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
