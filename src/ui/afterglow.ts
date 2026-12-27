import { useLayoutEffect, useRef, useState } from 'react';
import type { NormalizedRect, RedactionRect } from '../types/redaction';
import type { DetectionCandidate } from '../types/detection';
import { prefersStill } from './motion';

/** Something that is, or was, drawn over a page: a black box or a yellow suggestion. */
export interface Mark {
  id: string;
  kind: 'box' | 'suggestion';
  rects: NormalizedRect[];
}

/** What a moment ago was on the page and now isn't, and what has just been put there. */
export function markChanges(before: Mark[], now: Mark[]): { left: Mark[]; came: Mark[] } {
  const key = (m: Mark) => `${m.kind}:${m.id}`;
  const had = new Set(before.map(key));
  const has = new Set(now.map(key));
  return { left: before.filter((m) => !has.has(key(m))), came: now.filter((m) => !had.has(key(m))) };
}

/** A trace of a mark that has gone. */
export interface Trace extends Mark {
  key: number;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Explains changes to a page's marks without holding anything up. The page
 * always shows the outcome at once; this only adds what fades on top of it:
 *  - `traces`: where a box was lifted (undo, delete, clear) or a suggestion
 *    was answered, so the spot that changed can be found;
 *  - `drawn`: boxes and suggestions that arrived while the page was open, and
 *    so are drawn as a pen stroke. Marks that were already there when the page
 *    opened are not: coming back to a file shouldn't look like new work.
 */
export function useAfterglow(boxes: RedactionRect[], suggestions: DetectionCandidate[]) {
  const last = useRef<Mark[] | null>(null);
  const known = useRef(new Set<string>());
  const nextKey = useRef(0);
  const [traces, setTraces] = useState<Trace[]>([]);
  const [drawn, setDrawn] = useState(NONE);

  // Before the browser paints, so nothing flashes. Does nothing unless a mark
  // came or went (moving a box is neither).
  useLayoutEffect(() => {
    const now: Mark[] = [
      ...boxes.map((b): Mark => ({ id: b.id, kind: 'box', rects: [b.rect] })),
      ...suggestions.map((c): Mark => ({ id: c.id, kind: 'suggestion', rects: c.rects })),
    ];
    const before = last.current;
    last.current = now;
    if (!before) {
      suggestions.forEach((c) => known.current.add(c.id));
      return;
    }
    const { left, came } = markChanges(before, now);
    if (left.length === 0 && came.length === 0) return;
    // A suggestion that comes back (undo) was drawn before: the box lifting off it says enough.
    const fresh = came.filter((m) => m.kind === 'box' || !known.current.has(m.id));
    suggestions.forEach((c) => known.current.add(c.id));
    setDrawn((d) => {
      const next = new Set(d);
      left.forEach((m) => next.delete(m.id));
      fresh.forEach((m) => next.add(m.id));
      return next;
    });
    if (left.length > 0 && !prefersStill()) setTraces((t) => [...t, ...left.map((m) => ({ ...m, key: nextKey.current++ }))]);
  }, [boxes, suggestions]);

  return { traces, drawn, forget: (key: number) => setTraces((t) => t.filter((x) => x.key !== key)) };
}
