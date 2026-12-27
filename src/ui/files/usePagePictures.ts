import { useCallback, useEffect, useRef, useState } from 'react';
import type { Batch } from '../../batch/Batch';
import type { PageRef } from '../../batch/makeFile';
import { drawPreview } from '../../batch/preview';
import { shownPages } from '../../batch/same';

export const keyOf = (p: PageRef) => `${p.id}:${p.page}`;

/** The previews panel's own picture of page 1, if it's the right way up. */
function readyMade(batch: Batch, { id, page }: PageRef): string | undefined {
  const f = batch.file(id);
  return page === 0 && f?.preview && f.preview.rotation === shownPages(f)[0]?.rotation ? f.preview.url : undefined;
}

/**
 * Small pictures of pages for the Export screen. First pages are already
 * drawn for the previews; the others are drawn when they come into view, one
 * file open at a time. `rest`: stop for now (a file is being made).
 */
export function usePagePictures(batch: Batch, rest: boolean) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const queue = useRef<PageRef[]>([]);
  const asked = useRef(new Set<string>());
  const wake = useRef<() => void>(() => {});
  const made = useRef<string[]>([]);
  useEffect(() => {
    const all = made.current;
    const seen = asked.current;
    return () => {
      all.forEach((u) => URL.revokeObjectURL(u));
      all.length = 0;
      seen.clear();
    };
  }, []);

  useEffect(() => {
    if (rest) return;
    const stop = new AbortController();
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      while (queue.current.length && !stop.signal.aborted) {
        const { id } = queue.current[0];
        try {
          const { doc, done } = await batch.openForExport(id, stop.signal);
          try {
            for (let next; !stop.signal.aborted && (next = queue.current.find((p) => p.id === id)); ) {
              const f = batch.file(id);
              const drawn = f && (await drawPreview(doc.proxy, shownPages(f)[next.page]));
              if (stop.signal.aborted) {
                if (drawn) URL.revokeObjectURL(drawn.url);
                break;
              }
              queue.current = queue.current.filter((p) => p !== next);
              if (!drawn) continue;
              made.current.push(drawn.url);
              const key = keyOf(next);
              setUrls((u) => ({ ...u, [key]: drawn.url }));
            }
          } finally {
            await done();
          }
        } catch {
          // A picture is a help, not a must: the page stays blank.
          if (!stop.signal.aborted) queue.current = queue.current.filter((p) => p.id !== id);
        }
      }
      running = false;
    };
    wake.current = () => void run();
    void run();
    return () => {
      stop.abort();
      wake.current = () => {};
    };
  }, [batch, rest]);

  /** Call when a page comes into view. */
  const need = useCallback((p: PageRef) => {
    if (asked.current.has(keyOf(p)) || readyMade(batch, p)) return;
    asked.current.add(keyOf(p));
    queue.current.push(p);
    wake.current();
  }, [batch]);
  /** The picture, if there is one yet. */
  const pictureOf = (p: PageRef) => readyMade(batch, p) ?? urls[keyOf(p)];
  return { need, pictureOf };
}
