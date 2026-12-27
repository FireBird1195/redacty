import { useEffect, useRef, type RefObject } from 'react';
import { Icon } from '../Icon';

interface Props {
  hasPrevious: boolean;
  hasNext: boolean;
  onGo: (step: 1 | -1) => void;
  /** The arrow last pressed. Each file gets a fresh page, and focus returns to the same arrow on it. */
  pressedRef: RefObject<1 | -1 | null>;
}

/** Larger screens: the arrows to the other files, at the centre left and centre right of the page. Phones have the file strip. */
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
  const look =
    'absolute top-1/2 z-10 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-cream text-case-ink shadow-[0_4px_16px_rgb(0_0_0/0.45)] transition-[scale] duration-150 hover:scale-105 active:scale-95 disabled:pointer-events-none disabled:opacity-0';
  return (
    <div role="group" aria-label="Files" className="max-ed:hidden">
      <button ref={before} type="button" aria-label="Previous file" title="Previous file (left arrow key)" disabled={!hasPrevious} onClick={() => go(-1)} className={`${look} left-3`}>
        <Icon name="chevronLeft" className="size-6" />
      </button>
      <button ref={after} type="button" aria-label="Next file" title="Next file (right arrow key)" disabled={!hasNext} onClick={() => go(1)} className={`${look} right-4`}>
        <Icon name="chevronRight" className="size-6" />
      </button>
    </div>
  );
}
