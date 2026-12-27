import { useEffect, useState, type RefObject } from 'react';
import { BEHIND } from './Backdrop';

/**
 * Phones: darkens the pages while suggestions are reviewed one by one, all but
 * the suggestion on the card. It lies on the pages, so they still scroll under
 * a finger; a tap ends the review. The clear part lets taps through, so
 * tapping the suggestion itself blacks it out, as it always does.
 */
export function ReviewShade({ column, current, onClose }: { column: RefObject<HTMLDivElement | null>; current: string | null; onClose: () => void }) {
  const [clear, setClear] = useState<string>();
  useEffect(() => {
    const el = column.current;
    if (!el) return;
    const measure = () => {
      const marks = current ? [...el.querySelectorAll(`[data-candidate-id="${CSS.escape(current)}"]`)].map((m) => m.getBoundingClientRect()) : [];
      if (marks.length === 0) return setClear(undefined);
      const { left, top } = el.getBoundingClientRect();
      const room = 8;
      const x0 = Math.min(...marks.map((m) => m.left)) - left - room;
      const x1 = Math.max(...marks.map((m) => m.right)) - left + room;
      const y0 = Math.min(...marks.map((m) => m.top)) - top - room;
      const y1 = Math.max(...marks.map((m) => m.bottom)) - top + room;
      const px = (...at: number[]) => at.map((n) => `${n.toFixed(1)}px`).join(' ');
      setClear(`polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${px(x0, y0)}, ${px(x1, y0)}, ${px(x1, y1)}, ${px(x0, y1)}, ${px(x0, y0)})`);
    };
    // Zooming and turning the phone move the suggestion too.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [column, current]);
  return <div aria-hidden data-testid="review-shade" onClick={onClose} className={`fade-in absolute inset-0 z-10 ed:hidden ${BEHIND}`} style={{ clipPath: clear }} />;
}
