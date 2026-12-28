import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { coveredShare } from '../../batch/combine';
import { around, findOnPage, type Found } from '../../geometry/findText';
import type { SelectableWord } from '../../geometry/textSelect';
import type { DetectionCandidate } from '../../types/detection';
import type { RedactionRect } from '../../types/redaction';

/** One place the word appears, shaped like a suggestion so the page can outline it the same way. */
export interface Place extends DetectionCandidate {
  before: string;
  after: string;
}

export interface Finder {
  query: string;
  onQuery: (q: string) => void;
  /** Places still visible, in page order. */
  places: Place[];
  /** Places already under a box. */
  hidden: number;
  /** Only found inside longer words. */
  inside: boolean;
  loading: boolean;
}

interface Source {
  pageCount: number;
  wordsOf: (page: number) => () => Promise<SelectableWord[]>;
  ocrWords: Readonly<Record<number, SelectableWord[]>>;
  boxes: RedactionRect[];
  isRemoved: (page: number) => boolean;
}

/** Every place a typed word appears in this file. Its pages are read once, when something is first typed. */
export function useFinder({ pageCount, wordsOf, ocrWords, boxes, isRemoved }: Source): Finder {
  const [query, setQuery] = useState('');
  const wanted = useDeferredValue(query.trim());
  const [text, setText] = useState<SelectableWord[][] | null>(null);
  const active = wanted.length > 0;
  useEffect(() => {
    if (!active || text) return;
    let live = true;
    // A page that can't be read has no words; the review list says so already.
    void Promise.all(Array.from({ length: pageCount }, (_, i) => wordsOf(i)().catch(() => []))).then((all) => live && setText(all));
    return () => {
      live = false;
    };
  }, [active, text, pageCount, wordsOf]);

  const all = useMemo(() => {
    if (!text || !active) return { places: [], inside: false };
    const look = (part: boolean): Place[] =>
      text.flatMap((words, page) => {
        const place = (list: SelectableWord[], kind: string) => (f: Found) => ({
          id: `find-${kind}-${page}-${f.from}-${f.to}`,
          page,
          category: 'found' as const,
          matchedText: f.text,
          rects: f.rects,
          validation: 'format-only' as const,
          fromImage: kind === 'image',
          ...around(list, f),
        });
        const printed = findOnPage(words, wanted, part).map(place(words, 'text'));
        const pictured = ocrWords[page] ?? [];
        // A page read both ways gives each word twice.
        const under = printed.flatMap((p) => p.rects);
        const inImages = findOnPage(pictured, wanted, part)
          .map(place(pictured, 'image'))
          .filter((p) => !p.rects.every((r) => coveredShare(r, under) > 0.5));
        return [...printed, ...inImages];
      });
    const whole = look(false);
    return whole.length ? { places: whole, inside: false } : { places: look(true), inside: true };
  }, [text, active, wanted, ocrWords]);

  const kept = all.places.filter((p) => !isRemoved(p.page));
  const places = kept.filter((p) => {
    const over = boxes.filter((b) => b.page === p.page).map((b) => b.rect);
    return !p.rects.every((r) => coveredShare(r, over) >= 0.9);
  });
  return { query, onQuery: setQuery, places, hidden: kept.length - places.length, inside: all.inside, loading: active && !text };
}
