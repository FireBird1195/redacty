import type { DetectionCandidate } from '../types/detection';
import type { NormalizedRect } from '../types/redaction';

function overlapShare(a: NormalizedRect, b: NormalizedRect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const area = a.width * a.height;
  return w > 0 && h > 0 && area > 0 ? (w * h) / area : 0;
}

/**
 * Drops findings that are already listed: a new finding is a duplicate when
 * most of its first box sits on a box of an existing finding on the same page.
 * Used when a deeper scan re-reads pages that were already checked.
 */
export function withoutDuplicates(found: DetectionCandidate[], existing: DetectionCandidate[]): DetectionCandidate[] {
  const kept: DetectionCandidate[] = [];
  for (const c of found) {
    const r = c.rects[0];
    if (!r) continue;
    const seen = [...existing, ...kept].some((e) => e.page === c.page && e.rects.some((er) => overlapShare(r, er) > 0.5));
    if (!seen) kept.push(c);
  }
  return kept;
}
