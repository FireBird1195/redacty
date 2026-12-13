import { describe, expect, it } from 'vitest';
import { oneSuggestionPerSpot, withoutDuplicates } from '../../src/detect/dedupe';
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

describe('one suggestion per spot', () => {
  const box = (id: string, category: DetectionCandidate['category'], x: number, y: number, width: number, height: number): DetectionCandidate =>
    ({ id, page: 0, category, matchedText: id, rects: [{ x, y, width, height }], validation: 'format-only' }) as DetectionCandidate;

  it('drops a bigger box from another check that holds the same detail', () => {
    // The page text found the email; the image reader found it again with a wider box.
    const out = oneSuggestionPerSpot([box('text', 'email', 0.4, 0.1, 0.15, 0.015), box('ocr', 'email', 0.38, 0.095, 0.25, 0.03)]);
    expect(out.map((c) => c.id)).toEqual(['text']);
  });

  it('keeps details side by side, and keeps a whole-image suggestion with the details inside it', () => {
    const out = oneSuggestionPerSpot([
      box('a', 'pan', 0.1, 0.1, 0.1, 0.02),
      box('b', 'phone_in', 0.25, 0.1, 0.1, 0.02),
      box('photo', 'image', 0.05, 0.05, 0.5, 0.2),
    ]);
    expect(out.map((c) => c.id)).toEqual(['a', 'b', 'photo']);
  });
});
