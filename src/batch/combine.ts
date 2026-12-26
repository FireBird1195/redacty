import { oneSuggestionPerSpot } from '../detect/dedupe';
import { imageCandidates, imagesToRead } from '../detect/imageCandidates';
import type { DetectionCandidate } from '../types/detection';
import type { NormalizedRect } from '../types/redaction';
import type { BatchFile, Reading, SameSpots } from './types';

/** How much of `r` the others cover, together (0 to 1). Measured on a small grid, so overlaps aren't counted twice. */
export function coveredShare(r: NormalizedRect, others: NormalizedRect[]): number {
  const near = others.filter((o) => o.x < r.x + r.width && o.x + o.width > r.x && o.y < r.y + r.height && o.y + o.height > r.y);
  if (near.length === 0 || r.width <= 0 || r.height <= 0) return 0;
  const COLS = 40;
  const ROWS = 10;
  let hit = 0;
  for (let i = 0; i < COLS; i++) {
    for (let j = 0; j < ROWS; j++) {
      const x = r.x + ((i + 0.5) / COLS) * r.width;
      const y = r.y + ((j + 0.5) / ROWS) * r.height;
      if (near.some((o) => x >= o.x && x <= o.x + o.width && y >= o.y && y <= o.y + o.height)) hit++;
    }
  }
  return hit / (COLS * ROWS);
}

const barcodesSettled = (r: Reading) => r.barcodes.status === 'done' || r.barcodes.status === 'partial' || r.barcodes.status === 'error';

/** What the automatic checks found, each detail once. */
export function detected(r: Reading): DetectionCandidate[] {
  if (r.scan.status !== 'done') return [];
  const codes = r.barcodes.status === 'waiting' ? [] : r.barcodes.found;
  const { candidates, pageText, imageRegions, textOverImage } = r.scan.result;
  return oneSuggestionPerSpot([
    ...candidates,
    ...codes,
    ...r.ocrCandidates,
    ...(barcodesSettled(r) ? imageCandidates(pageText, imageRegions, codes, textOverImage) : []),
  ]);
}

export interface Suggestions {
  list: DetectionCandidate[];
  /** Suggestions that sit on a spot from an earlier file: true when we're sure it's the right one. */
  same: Map<string, boolean>;
}

/**
 * Puts the same-spot suggestions together with what the checks found, so each
 * detail is suggested once. Where a check found the whole detail, its own
 * suggestion stays (it says what it is); where it found less (half a name),
 * the spot's bigger box takes its place. Anything already decided stays.
 */
export function combine(found: DetectionCandidate[], same: SameSpots | null, decided: (id: string) => boolean): Suggestions {
  const from = new Map<string, boolean>();
  if (!same) return { list: found, same: from };
  const spots: DetectionCandidate[] = [];
  for (const c of same.candidates) {
    const here = found.filter((f) => f.page === c.page && f.category !== 'image');
    const whole = !decided(c.id) && c.rects.every((r) => coveredShare(r, here.flatMap((f) => f.rects)) >= 0.85);
    if (!whole) {
      spots.push(c);
      from.set(c.id, same.sure[c.id] ?? false);
      continue;
    }
    for (const f of here) if (f.rects.some((r) => coveredShare(r, c.rects) >= 0.5)) from.set(f.id, same.sure[c.id] || from.get(f.id) || false);
  }
  const rest = found.filter((f) => decided(f.id) || !f.rects.every((r) => coveredShare(r, spots.filter((s) => s.page === f.page).flatMap((s) => s.rects)) >= 0.9));
  return { list: [...spots, ...rest], same: from };
}

export const acceptedIds = (f: BatchFile) => new Set(f.redactions.present.boxes.flatMap((b) => (b.detectionId ? [b.detectionId] : [])));

/** Images on this page the image reader still has to look at. */
export function readableImages(r: Reading, page: number): NormalizedRect[] {
  return r.scan.status === 'done' ? imagesToRead(r.scan.result.imageRegions, r.scan.result.textOverImage, page) : [];
}
