import { useEffect, useRef, type RefObject } from 'react';
import { Icon } from '../Icon';
import { btn } from '../kit';

interface Props {
  hasPrevious: boolean;
  hasNext: boolean;
  onGo: (step: 1 | -1) => void;
  /** The arrow last pressed. Each file gets a fresh page, and focus returns to the same arrow on it. */
  pressedRef: RefObject<1 | -1 | null>;
}

/**
 * Larger screens: the arrows to the other files, beside the file's name. Next
 * to the page they covered its edge on a laptop, or made it narrower than when
 * it's the only file. Phones have the file strip.
 */
export function FileArrows({ hasPrevious, hasNext, onGo, pressedRef }: Props) {
  const before = useRef<HTMLButtonElement>(null);
  const after = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!pressedRef.current || document.activeElement !== document.body) return;
    const [wanted, other] = pressedRef.current === 1 ? [after, before] : [before, after];
    (wanted.current?.disabled ? other : wanted).current?.focus({ preventScroll: true });
  }, [pressedRef]);
  const go = (step: 1 | -1) => {
    pressedRef.current = step;
    onGo(step);
  };
  const look = `${btn.icon} h-8 rounded-none disabled:opacity-35`;
  return (
    <div role="group" aria-label="Files" className="flex shrink-0 items-center divide-x divide-rule rounded-[var(--radius-ctl)] ring-1 ring-rule-strong ring-inset max-ed:hidden">
      <button ref={before} type="button" aria-label="Previous file" data-tip="Previous file (left arrow key)" data-tip-align="start" disabled={!hasPrevious} onClick={() => go(-1)} className={`${look} rounded-l-[var(--radius-ctl)]`}>
        <Icon name="chevronLeft" className="size-5" />
      </button>
      <button ref={after} type="button" aria-label="Next file" data-tip="Next file (right arrow key)" data-tip-align="start" disabled={!hasNext} onClick={() => go(1)} className={`${look} rounded-r-[var(--radius-ctl)]`}>
        <Icon name="chevronRight" className="size-5" />
      </button>
    </div>
  );
}
