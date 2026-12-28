import type { DetectionCandidate } from '../../types/detection';

/** Details with nothing to compare: a picture has no value of its own. */
const NO_VALUE = new Set(['image', 'layout', 'found']);

/**
 * The same detail found in several places ("4417 7025" on every page of a
 * statement), so one press can redact them all. Returns the others still
 * waiting, with this one, or just this one.
 */
export function sameDetail(c: DetectionCandidate, pending: DetectionCandidate[]): DetectionCandidate[] {
  if (NO_VALUE.has(c.category)) return [c];
  const key = (x: DetectionCandidate) => x.matchedText.toLowerCase().replace(/[\s.-]/g, '');
  const mine = key(c);
  return pending.filter((x) => x.category === c.category && key(x) === mine);
}
