import { describe, expect, it } from 'vitest';
import { groupSuggestions, placesLabel, sameDetail } from '../../src/ui/suggestionGroups';
import type { DetectionCandidate } from '../../src/types/detection';

const c = (id: string, page: number, matchedText: string, category: DetectionCandidate['category'] = 'name'): DetectionCandidate =>
  ({ id, page, category, matchedText, rects: [{ x: 0, y: 0, width: 0.1, height: 0.02 }], validation: 'format-only' }) as DetectionCandidate;

describe('one row per detail', () => {
  const list = [c('a', 1, 'ASHA TESTUSER'), c('b', 2, 'Asha  Testuser'), c('p', 2, 'ABCPT1234Q', 'pan'), c('d', 3, 'ASHA TESTUSER')];

  it('groups the same detail, ignoring letter case and spacing, in order of first appearance', () => {
    expect(groupSuggestions(list).map((g) => g.items.map((i) => i.id))).toEqual([['a', 'b', 'd'], ['p']]);
  });

  it('never groups pictures', () => {
    expect(groupSuggestions([c('i1', 0, 'Image, 20% × 10% of the page', 'image'), c('i2', 0, 'Image, 20% × 10% of the page', 'image')])).toHaveLength(2);
  });

  it('finds every place of a tapped detail', () => {
    expect(sameDetail(list[3], list).map((i) => i.id)).toEqual(['a', 'b', 'd']);
  });

  it('says where, briefly', () => {
    expect(placesLabel([c('a', 2, 'x')])).toBe('Page 3');
    expect(placesLabel([c('a', 1, 'x'), c('b', 1, 'x')])).toBe('Page 2 (2 places)');
    expect(placesLabel([c('a', 1, 'x'), c('b', 4, 'x')])).toBe('Pages 2 and 5 (2 places)');
    expect(placesLabel([1, 2, 3, 6, 6].map((p, i) => c(String(i), p, 'x')))).toBe('Pages 2–4 and 7 (5 places)');
  });
});
