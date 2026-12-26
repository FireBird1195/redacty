/** Between a file in the set and Saved Layouts: what a file teaches, and where a layout's spots are in it. */
import { displayedSizePt } from '../geometry/viewport';
import { bestMatch } from '../layouts/match';
import type { Example, Layout, PageWords } from '../layouts/types';
import { LAYOUT_PAGES } from '../lib/limits';
import { effectiveRotation, NO_EDIT } from '../state/redactionReducer';
import type { DetectionCandidate } from '../types/detection';
import { acceptedIds, coveredShare, detected } from './combine';
import type { BatchFile, SameSpots } from './types';

/** The file's pages, turned the way they are shown. */
export function shownPages(f: BatchFile) {
  const edits = f.redactions.present.pages;
  return (f.info?.pages ?? []).map((p) => ({ ...p, rotation: effectiveRotation(p.rotation, edits[p.index] ?? NO_EDIT) }));
}

export function pageWordsOf(f: BatchFile): PageWords[] {
  if (f.reading.scan.status !== 'done') return [];
  const text = f.reading.scan.result.words ?? [];
  return shownPages(f)
    .slice(0, LAYOUT_PAGES)
    .map((p) => {
      const size = displayedSizePt(p);
      return { aspect: size.width / size.height, rotation: p.rotation, words: [...(text[p.index] ?? []), ...(f.reading.ocrWords[p.index] ?? [])] };
    });
}

/** What this file teaches, or null if it says nothing (not read yet, or no boxes). */
export function exampleOf(f: BatchFile, pending: DetectionCandidate[]): Example | null {
  const { boxes } = f.redactions.present;
  if (boxes.length === 0 || f.reading.scan.status !== 'done') return null;
  const accepted = acceptedIds(f);
  const on = (page: number) => boxes.filter((b) => b.page === page).map((b) => b.rect);
  return {
    id: f.id,
    pages: pageWordsOf(f),
    boxes: boxes.map((b) => ({ page: b.page, rect: b.rect, group: b.detectionId })),
    open: pending.flatMap((c) => c.rects.map((rect) => ({ page: c.page, rect }))),
    found: detected(f.reading).map((c) => ({
      page: c.page,
      category: c.category,
      rects: c.rects,
      redacted: accepted.has(c.id) || c.rects.every((r) => coveredShare(r, on(c.page)) >= 0.85),
    })),
  };
}

/** Where the layouts' spots are in this file, or null if none of them fits. */
export function findSameSpots(f: BatchFile, layouts: Layout[]): SameSpots | null {
  const match = layouts.length ? bestMatch(layouts, pageWordsOf(f)) : null;
  if (!match) return null;
  const name = match.layout.name;
  const { boxes } = f.redactions.present;
  const sure: Record<string, boolean> = {};
  const candidates: DetectionCandidate[] = [];
  for (const p of match.placed) {
    const covering = boxes.filter((b) => b.page === p.page).map((b) => b.rect);
    if (p.rects.every((r) => coveredShare(r, covering) >= 0.9)) continue; // already hidden
    const id = `same-${match.layout.id}-${p.page}-${p.spotId}`;
    sure[id] = p.sure;
    candidates.push({
      id,
      page: p.page,
      category: 'layout',
      matchedText: p.text || 'A picture or blank area',
      rects: p.rects,
      validation: 'format-only',
      evidence: !p.sure ? 'please check: its label is missing here' : name ? `from your layout "${name}"` : 'you hid this spot in another file',
    });
  }
  return { name, candidates, sure, kinds: match.layout.kinds };
}
