import { describe, expect, it } from 'vitest';
import { withoutDuplicates } from '../../src/detect/dedupe';
import type { DetectionCandidate } from '../../src/types/detection';

const cand = (id: string, page: number, x: number, y: number): DetectionCandidate =>
  ({ id, page, category: 'pan', matchedText: id, rects: [{ x, y, width: 0.2, height: 0.03 }], validation: 'format-only' }) as DetectionCandidate;

describe('withoutDuplicates', () => {
  it('drops a finding sitting on an existing one, keeps new ones', () => {
    const existing = [cand('a', 0, 0.1, 0.1)];
    const found = [cand('b', 0, 0.11, 0.1), cand('c', 0, 0.5, 0.5), cand('d', 1, 0.1, 0.1)];
    expect(withoutDuplicates(found, existing).map((c) => c.id)).toEqual(['c', 'd']);
  });
  it('drops repeats within the new batch too', () => {
    expect(withoutDuplicates([cand('a', 0, 0.1, 0.1), cand('b', 0, 0.1, 0.1)], []).map((c) => c.id)).toEqual(['a']);
  });
});
