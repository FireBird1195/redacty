import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '../Icon';
import { btn } from '../kit';
import type { DetectionCandidate } from '../../types/detection';
import { CATEGORY_LABELS } from '../../types/detection';
import { reason } from './findingReason';
import { sameDetail } from './repeats';

interface Props {
  /** Suggestions still waiting for a decision, in page order. */
  items: DetectionCandidate[];
  /** Bring this one into view on the page and outline it. */
  onFocus: (c: DetectionCandidate) => void;
  /** One, or the same detail everywhere it was found. */
  onRedact: (list: DetectionCandidate[]) => void;
  onSkip: (c: DetectionCandidate) => void;
  onRedactAll: () => void;
  /** "Redact all" covers the other open files too. */
  allFiles: boolean;
  onShowList: () => void;
  onClose: () => void;
}

/**
 * Phones: review suggestions one at a time. The page scrolls to the one
 * you're looking at and outlines it; below, a card says what it is, with
 * "Keep visible" and "Black it out". Swipe the card (or use the arrows) to
 * move on. Deciding moves to the next one by itself.
 *
 * Nothing is redacted without a tap (Principle 5).
 */
export function ReviewCarousel({ items, onFocus, onRedact, onSkip, onRedactAll, allFiles, onShowList, onClose }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const settle = useRef<number | undefined>(undefined);
  const [index, setIndex] = useState(0);
  const i = Math.min(index, Math.max(0, items.length - 1));
  const current = items[i];
  const everywhere = current ? sameDetail(current, items) : [];
  // The next card lands in the same place and looks much the same, so it slides
  // in: otherwise it's easy to miss that it changed, and tap again.
  const [arriving, setArriving] = useState<{ id: string; from: 1 | -1 } | null>(null);
  function decide(c: DetectionCandidate, act: (c: DetectionCandidate) => void) {
    const next = items[i + 1];
    const to = next ?? items[i - 1];
    setArriving(to ? { id: to.id, from: next ? 1 : -1 } : null);
    act(c);
  }

  // Whenever the card in view changes, show its suggestion on the page.
  const currentId = current?.id;
  useEffect(() => {
    if (current) onFocus(current);
    // Only when the suggestion changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  // After the last card is decided, the row is shorter: keep it on a real card.
  useEffect(() => {
    const el = row.current;
    if (el && Math.round(el.scrollLeft / el.clientWidth) !== i) el.scrollTo({ left: i * el.clientWidth });
  }, [i, items.length]);

  useEffect(() => () => window.clearTimeout(settle.current), []);

  function go(to: number) {
    const next = Math.max(0, Math.min(items.length - 1, to));
    setIndex(next);
    row.current?.scrollTo({ left: next * row.current.clientWidth, behavior: 'smooth' });
  }

  function onScroll() {
    // Wait for the swipe to settle, so the page doesn't jump through every card on the way.
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = row.current;
      if (!el) return;
      const at = Math.round(el.scrollLeft / el.clientWidth);
      if (at !== i) setIndex(at);
    }, 120);
  }

  return (
    <section
      aria-label="Review suggestions"
      data-testid="review-carousel"
      data-review
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="slide-up shrink-0 border-t border-manila-edge bg-paper pb-[env(safe-area-inset-bottom)] max-ed:order-3 ed:hidden"
    >
      <div className="flex items-center gap-1 px-2 pt-2">
        {items.length > 0 ? (
          <>
            <button type="button" aria-label="Previous suggestion" disabled={i === 0} onClick={() => go(i - 1)} className={`${btn.icon} size-8`}>
              <Icon name="chevronLeft" className="size-[18px]" />
            </button>
            <p className="min-w-14 text-center text-[14px] font-semibold tabular-nums" aria-live="polite" data-testid="review-count">
              {i + 1} of {items.length}
            </p>
            <button
              type="button"
              aria-label="Next suggestion"
              disabled={i >= items.length - 1}
              onClick={() => go(i + 1)}
              className={`${btn.icon} size-8`}
            >
              <Icon name="chevronRight" className="size-[18px]" />
            </button>
            <button type="button" onClick={onShowList} className={`${btn.quiet} ${btn.small} ml-auto`}>
              List
            </button>
            <button type="button" onClick={onRedactAll} className={`${btn.quiet} ${btn.small}`}>
              Redact all {allFiles ? 'files' : items.length}
            </button>
          </>
        ) : (
          <p className="pl-1 text-[14px] font-semibold">All suggestions checked</p>
        )}
        <button type="button" onClick={onClose} aria-label="Done" className={`${btn.secondary} ${btn.small} w-11 justify-center ${items.length ? '' : 'ml-auto'}`}>
          <Icon name="check" className="size-5" />
        </button>
      </div>

      {items.length > 0 ? (
        <div ref={row} onScroll={onScroll} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]">
          {items.map((c, n) => (
            <article
              key={c.id}
              aria-label={`Suggestion ${n + 1} of ${items.length}`}
              aria-hidden={n !== i}
              inert={n !== i}
              data-testid="review-card"
              className={`w-full shrink-0 snap-center overflow-x-clip px-3 pt-1.5 pb-3 ${arriving?.id === c.id ? 'next-in' : ''}`}
              style={{ '--from': arriving?.from } as CSSProperties}
            >
              <p className="text-[13px] text-ink-2">
                <span className="font-semibold text-ink">{CATEGORY_LABELS[c.category]}</span> · page {c.page + 1} · {reason(c)}
                {c.fromImage ? ', read from an image' : ''}
              </p>
              <p className="mt-1 truncate font-mono text-[17px]">
                <span className="-mx-0.5 bg-hl/60 px-0.5">{c.matchedText}</span>
              </p>
              <div className="mt-2.5 flex gap-2">
                <button type="button" onClick={() => decide(c, onSkip)} className={`${btn.secondary} flex-1 justify-center`}>
                  Keep visible
                </button>
                <button type="button" onClick={() => decide(c, () => onRedact([c]))} className={`${btn.primary} flex-1 justify-center`}>
                  Black it out
                </button>
              </div>
              {n === i && everywhere.length > 1 && (
                <button type="button" onClick={() => decide(c, () => onRedact(everywhere))} className={`${btn.quiet} mt-1 w-full justify-center underline underline-offset-4`}>
                  Black out in all {everywhere.length} places
                </button>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="px-3 pt-1.5 pb-3 text-[14px]">
          <p className="text-ink-2">Automatic checks can miss things, so give every page a quick look.</p>
          <button type="button" onClick={onShowList} className={`${btn.secondary} ${btn.small} mt-2`}>
            See the full list
          </button>
        </div>
      )}
    </section>
  );
}
