import type { DetectionCandidate } from '../types/detection';

/**
 * The same detail often appears many times (a name on every page of a
 * statement). In the list it is shown once, with all its places, and one tap
 * redacts all of them. Matching ignores letter case and spacing; pictures are
 * never grouped (two photos of the same size are different photos).
 */
export interface SuggestionGroup {
  key: string;
  items: DetectionCandidate[];
}

export function groupKey(c: DetectionCandidate): string {
  if (c.category === 'image') return `image|${c.id}`;
  return `${c.category}|${c.matchedText.toLowerCase().replace(/\s+/g, ' ').trim()}`;
}

/** Groups in the order their first item appears. */
export function groupSuggestions(candidates: DetectionCandidate[]): SuggestionGroup[] {
  const byKey = new Map<string, SuggestionGroup>();
  for (const c of candidates) {
    const key = groupKey(c);
    const g = byKey.get(key);
    if (g) g.items.push(c);
    else byKey.set(key, { key, items: [c] });
  }
  return [...byKey.values()];
}

/** Every suggestion with the same detail as this one (itself included). */
export function sameDetail(c: DetectionCandidate, candidates: DetectionCandidate[]): DetectionCandidate[] {
  const key = groupKey(c);
  return candidates.filter((o) => groupKey(o) === key);
}

/** "Page 3", "Pages 2 and 5", "Pages 2–4 and 7", plus "(6 places)" when there is more than one. */
export function placesLabel(items: DetectionCandidate[]): string {
  const pages = [...new Set(items.map((c) => c.page + 1))].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < pages.length; ) {
    let j = i;
    while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j++;
    if (j - i >= 2) runs.push(`${pages[i]}–${pages[j]}`);
    else for (let k = i; k <= j; k++) runs.push(String(pages[k]));
    i = j + 1;
  }
  const list = runs.length === 1 ? runs[0] : `${runs.slice(0, -1).join(', ')} and ${runs[runs.length - 1]}`;
  const where = `${pages.length === 1 ? 'Page' : 'Pages'} ${list}`;
  return items.length > 1 ? `${where} (${items.length} places)` : where;
}
