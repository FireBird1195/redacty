import { extractPageText } from '../pdf/text';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { DetectionCandidate, PageTextStatus, ScanResult } from '../types/detection';
import { knownNames, mentionsOnPage, newMentions, readPage } from './match';
import { looksLikeNoText, needsPictureReading } from './normalize';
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
  const alsoReadAsPicture: boolean[] = [];
  const words: SelectableWord[][] = [];
  const read: { page: number; text: string; taken: [number, number][] }[] = [];
  for (let i = 0; i < doc.numPages; i++) {
    if (options.signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    let text: { runs: TextRun[]; view: [number, number, number, number] } | null = null;
    try {
      text = await extractPageText(doc, i);
      if (looksLikeNoText(text.runs)) pageText.push('no-text');
      else {
        pageText.push('has-text');
        const found = readPage(text.runs, text.view, i);
        candidates.push(...found.candidates);
        read.push({ page: i, text: found.text, taken: found.taken });
      }
    } catch {
      pageText.push('error');
    }
    alsoReadAsPicture.push(pageText[i] === 'has-text' && text !== null && needsPictureReading(text.runs));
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
  // People named on one page are looked for on all the others. Only pages that
  // mention them are opened again, to work out where the words are.
  const names = knownNames(candidates);
  let more = false;
  for (const { page, text, taken } of names.length > 0 && read.length > 1 ? read : []) {
    const mentions = newMentions(text, names, taken);
    if (mentions.length === 0) continue;
    try {
      const again = await extractPageText(doc, page);
      candidates.push(...mentionsOnPage(mentions, again.runs, again.view, page));
      more = true;
    } catch {
      // The page was read once; what was found then stays.
    }
    if (options.signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
  }
  if (more) candidates.sort((a, b) => a.page - b.page);
  return { candidates, pageText, imageRegions, textOverImage, alsoReadAsPicture, words };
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
export function listPages(pages: readonly number[]): string {
  const n = pages.map((p) => String(p + 1));
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
