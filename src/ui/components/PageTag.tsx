/**
 * Phones: which page this is, beside the pages while they scroll. It rides
 * down the edge like a scrollbar and can be dragged like one, so page 80 of
 * 100 is one gesture away. Then it fades, and leaves the page clear.
 */
import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { hintSeen, markHintSeen } from '../hintsSeen';

interface Props {
  scroller: RefObject<HTMLDivElement | null>;
  current: number;
  total: number;
  /** Room at the end for the way on to the next file, which the tag must not cover. */
  endRoom: boolean;
  onGo: (page: number) => void;
}

/** Below the zoom buttons. */
const TOP = 60;
const HEIGHT = 44;
const LINGER_MS = 1400;

export function PageTag({ scroller, current, total, endRoom, onGo }: Props) {
  const bottom = endRoom ? 124 : 12;
  const tag = useRef<HTMLDivElement>(null);
  const held = useRef<number | null>(null);
  const fade = useRef<number | undefined>(undefined);

  // Straight to the element: a state change on every scroll would re-draw the editor.
  const show = useRef<(quietly?: boolean) => void>(() => {});
  useEffect(() => {
    show.current = (quietly) => {
      const el = scroller.current;
      const t = tag.current;
      if (!el || !t) return;
      const room = el.scrollHeight - el.clientHeight;
      const track = Math.max(0, el.clientHeight - TOP - bottom - HEIGHT);
      t.style.transform = `translateY(${TOP + (room > 0 ? track * Math.min(1, Math.max(0, el.scrollTop / room)) : 0)}px)`;
      if (quietly) return;
      t.dataset.on = '';
      window.clearTimeout(fade.current);
      const away = () => {
        if (held.current !== null) return;
        // A slow phone may not have drawn it yet: it goes once it has been seen.
        if (Number(getComputedStyle(t).opacity) < 1) fade.current = window.setTimeout(away, LINGER_MS);
        else delete t.dataset.on;
      };
      fade.current = window.setTimeout(away, LINGER_MS);
    };
  });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => show.current();
    el.addEventListener('scroll', onScroll, { passive: true });
    // Once when the first file opens, so people have seen it before they need it.
    show.current(hintSeen('page-tag'));
    markHintSeen('page-tag');
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.clearTimeout(fade.current);
    };
  }, [scroller]);

  function drag(e: PointerEvent) {
    const el = scroller.current;
    if (held.current === null || !el) return;
    const track = Math.max(1, el.clientHeight - TOP - bottom - HEIGHT);
    const y = e.clientY - el.getBoundingClientRect().top - TOP - held.current;
    el.scrollTo({ top: Math.min(1, Math.max(0, y / track)) * (el.scrollHeight - el.clientHeight), behavior: 'auto' });
  }
  function drop() {
    held.current = null;
    show.current();
  }

  return (
    <div
      ref={tag}
      role="slider"
      tabIndex={0}
      aria-label="Page"
      aria-orientation="vertical"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={current + 1}
      aria-valuetext={`Page ${current + 1} of ${total}`}
      data-testid="page-tag"
      onPointerDown={(e) => {
        held.current = e.clientY - e.currentTarget.getBoundingClientRect().top;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={drag}
      onPointerUp={drop}
      onPointerCancel={drop}
      onFocus={() => show.current()}
      onKeyDown={(e) => {
        const to = { ArrowDown: current + 1, ArrowRight: current + 1, ArrowUp: current - 1, ArrowLeft: current - 1, PageDown: current + 10, PageUp: current - 10, Home: 0, End: total - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        onGo(to);
      }}
      className="page-tag absolute top-0 right-0 z-10 flex h-11 touch-none items-center rounded-l-full bg-night py-1 pr-3 pl-4 text-[14px] font-semibold text-chalk tabular-nums shadow-[0_4px_14px_rgb(0_0_0/0.45)] select-none ed:hidden"
    >
      {current + 1}
      <span className="font-normal text-chalk-dim">&nbsp;/&nbsp;{total}</span>
    </div>
  );
}
