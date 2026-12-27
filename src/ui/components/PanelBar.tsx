import { btn } from '../kit';
import { Icon } from '../Icon';

interface ToggleProps {
  /** Which edge of the screen the panel sits on. */
  side: 'left' | 'right';
  name: string;
  open: boolean;
  onToggle: () => void;
  /** The id of what it shows and hides. */
  controls: string;
  /** How many things in it still wait for the person. Shown on the icon while folded, so folding doesn't hide them. */
  left?: number;
  /** Everything in it is dealt with. */
  done?: boolean;
}

/**
 * Folds a side panel away and brings it back. It lives in the panel itself and
 * stays in the same spot either way, so a second click undoes the first.
 */
export function PanelToggle({ side, name, open, onToggle, controls, left = 0, done = false }: ToggleProps) {
  const words = name.toLowerCase();
  const note = left > 0 ? ` (${left} left)` : done ? ' (all done)' : '';
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      data-tip={open ? `Hide ${words}` : `Show ${words}${note}`}
      data-tip-align={side === 'left' ? 'start' : 'end'}
      onClick={onToggle}
      className={`${btn.icon} shrink-0`}
    >
      <Icon name={side === 'left' ? 'panelLeft' : 'panelRight'} />
      {/* Spoken as "Review 7 left", like the phone's button, with the number people see in it. */}
      <span className="sr-only">{name}</span>
      {left > 0 && (
        <>
          {' '}
          <span
            className={
              open
                ? 'sr-only'
                : 'absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-stamp px-1 text-center text-[11px] leading-4 font-semibold text-white tabular-nums'
            }
          >
            {left}
          </span>
          <span className="sr-only"> left</span>
        </>
      )}
      {done && <span className="sr-only"> (all done)</span>}
    </button>
  );
}

/** How wide a side panel is when folded: its button, with 4 px each side, and the border. */
export const FOLDED = 'ed:w-[45px]';

/** The top of a side panel: its name, and the button on the screen's edge. Larger screens only. */
export function PanelBar(toggle: ToggleProps) {
  return (
    <div className={`hidden h-11 shrink-0 items-center gap-1.5 px-1 ed:flex ${toggle.side === 'right' ? 'flex-row-reverse' : ''}`}>
      <PanelToggle {...toggle} />
      {toggle.open && <h2 className={`min-w-0 flex-1 truncate text-[15px] font-bold tracking-[-0.01em] ${toggle.side === 'right' ? 'pl-3' : ''}`}>{toggle.name}</h2>}
    </div>
  );
}
