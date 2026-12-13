import type { DetectionCandidate } from '../types/detection';
import type { NormalizedRect } from '../types/redaction';

/** How much of the smaller of two boxes they share (0 to 1). */
function overlapShare(a: NormalizedRect, b: NormalizedRect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const smaller = Math.min(a.width * a.height, b.width * b.height);
  return w > 0 && h > 0 && smaller > 0 ? (w * h) / smaller : 0;
}

function sameSpot(a: DetectionCandidate, b: DetectionCandidate): boolean {
  return a.page === b.page && a.rects.some((ar) => b.rects.some((br) => overlapShare(ar, br) > 0.5));
}

/**
 * Drops findings that are already listed: a new finding is a duplicate when
 * one of its boxes and a box of an existing finding on the same page mostly
 * cover each other (more than half of the smaller one). Different checks (page
 * text, image reader, QR reader) can find the same detail with boxes of
 * different sizes; each detail should be suggested once.
 */
export function withoutDuplicates(found: DetectionCandidate[], existing: DetectionCandidate[]): DetectionCandidate[] {
  const kept: DetectionCandidate[] = [];
  for (const c of found) {
    if (!c.rects[0]) continue;
    if (![...existing, ...kept].some((e) => sameSpot(c, e))) kept.push(c);
  }
  return kept;
}

/**
 * The final list: earlier findings win, so a suggestion never disappears
 * once shown (findings arrive in order: page text, QR codes, image reader).
 * Whole-image suggestions are left as they are: the details found inside a
 * picture are listed beside it on purpose.
 */
export function oneSuggestionPerSpot(candidates: DetectionCandidate[]): DetectionCandidate[] {
  const kept: DetectionCandidate[] = [];
  for (const c of candidates) {
    if (c.category !== 'image' && kept.some((k) => k.category !== 'image' && sameSpot(c, k))) continue;
    kept.push(c);
  }
  return kept;
}
