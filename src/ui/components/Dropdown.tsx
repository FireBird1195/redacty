/**
 * The app's one dropdown. Each row has a name, a detail lined up on the right
 * (dimensions, DPI) and a short line on what it's for. Phones get the same
 * list as a sheet from the bottom.
 *
 * It opens in the browser's top layer (popover), so a dialog never cuts it
 * off. Focus stays on the button; arrows, Home, End, typing a name, Enter and
 * Escape work as in any list.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../Icon';
import { field, fieldLabel } from '../kit';

export interface Option<T extends string> {
  value: T;
  label: string;
  /** On the right, in lined-up figures. */
  detail?: string;
  line?: string;
  /** Starts a new group: a thin rule above it. */
  rule?: boolean;
}

interface Props<T extends string> {
  label: string;
  value: T;
  options: Option<T>[];
  onPick: (value: T) => void;
  /** One quiet line under the closed field. */
  hint?: ReactNode;
  /** Stays at the bottom of the open list, reached with Tab. */
  footer?: ReactNode;
}

/** Narrower than this, it's a sheet from the bottom. */
const PHONE = 640;
const ROOM = 12;

export function Dropdown<T extends string>({ label, value, options, onPick, hint, footer }: Props<T>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const chosen = Math.max(0, options.findIndex((o) => o.value === value));
  const [active, setActive] = useState(chosen);
  /** The active row is outlined only for people using the keyboard. */
  const [byKey, setByKey] = useState(false);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });

  function show(key = false) {
    const b = button.current!.getBoundingClientRect();
    if (window.innerWidth < PHONE) setPlace(null);
    else {
      const width = Math.max(b.width, 300);
      const below = window.innerHeight - b.bottom - ROOM;
      const above = b.top - ROOM;
      const up = below < 260 && above > below;
      setPlace({
        width,
        left: Math.max(ROOM, Math.min(b.right - width, window.innerWidth - width - ROOM)),
        maxHeight: Math.min(440, (up ? above : below) - 6),
        ...(up ? { bottom: window.innerHeight - b.top + 6 } : { top: b.bottom + 6 }),
      });
    }
    setActive(chosen);
    setByKey(key);
    setOpen(true);
  }

  useLayoutEffect(() => {
    if (!open) return;
    layer.current?.showPopover?.();
    list.current?.children[active]?.scrollIntoView({ block: 'center' });
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [open]);

  function pick(i: number) {
    setOpen(false);
    if (options[i].value !== value) onPick(options[i].value);
  }
  function move(to: number) {
    const i = Math.max(0, Math.min(options.length - 1, to));
    setActive(i);
    setByKey(true);
    list.current?.children[i]?.scrollIntoView({ block: 'nearest' });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const letter = e.key.length === 1 && e.key !== ' ' ? e.key : typed.current.text && e.key === ' ' && Date.now() - typed.current.at < 600 ? ' ' : '';
    if (letter) {
      e.preventDefault();
      if (!open) show(true);
      const t = typed.current;
      t.text = (Date.now() - t.at < 600 ? t.text : '') + letter.toLowerCase();
      t.at = Date.now();
      const found = options.findIndex((o) => o.label.toLowerCase().startsWith(t.text));
      const inside = found >= 0 ? found : options.findIndex((o) => o.label.toLowerCase().includes(t.text));
      if (inside >= 0) move(inside);
      return;
    }
    if (!open) {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      return show(true);
    }
    const to = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: options.length - 1, PageDown: active + 5, PageUp: active - 5 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      move(to);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Tab') {
      const next = e.shiftKey ? null : foot.current?.querySelector<HTMLElement>('input:checked, button');
      if (!next) return setOpen(false);
      e.preventDefault();
      e.stopPropagation();
      next.focus();
    }
  }

  return (
    <div>
      <span id={`${id}-label`} className={fieldLabel}>
        {label}
      </span>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        // Escape closes the list, not the dialog around it.
        data-keeps-escape={open || undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={`${field} flex items-center justify-between gap-2 text-left hover:bg-shade/60 aria-expanded:ring-2 aria-expanded:ring-ink`}
      >
        <span id={`${id}-value`} className="truncate">
          {options[chosen].label}
        </span>
        <Icon name="chevronDown" className={`size-4 shrink-0 text-ink-2 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-ink-2 tabular-nums">
          {hint}
        </p>
      )}
      {open && (
        // Covers the window, so a press anywhere else closes the list and does nothing more.
        <div
          ref={layer}
          popover="manual"
          className={`fixed inset-0 z-50 m-0 size-full max-h-none max-w-none border-0 bg-transparent p-0 text-ink fade-in ${place ? 'max-ed:!bg-night/55' : '!bg-night/55'}`}
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div
            style={place ?? undefined}
            className={
              place
                ? 'fade-in absolute flex flex-col overflow-hidden rounded-md bg-paper shadow-[0_0_0_1px_var(--color-rule),0_12px_32px_rgb(29_26_23/0.22)]'
                : 'slide-up absolute inset-x-0 bottom-0 flex max-h-[80dvh] flex-col rounded-t-xl bg-paper pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_32px_rgb(0_0_0/0.35)]'
            }
          >
            {!place && (
              <p aria-hidden className="shrink-0 px-[18px] pt-4 pb-2 text-[17px] font-bold">
                {label}
              </p>
            )}
            <ul ref={list} id={`${id}-list`} role="listbox" aria-labelledby={`${id}-label`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
              {options.map((o, i) => {
                const on = i === chosen;
                return (
                  <li
                    key={o.value}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={on}
                    onClick={() => pick(i)}
                    onPointerMove={() => {
                      setActive(i);
                      setByKey(false);
                    }}
                    className={[
                      'relative grid cursor-pointer grid-cols-[1fr_auto_18px] items-baseline gap-x-3 rounded px-3 max-sm:py-3 sm:py-2',
                      o.rule ? 'mt-3 before:absolute before:inset-x-3 before:-top-1.5 before:h-px before:bg-rule' : '',
                      on ? 'bg-shade' : i === active ? 'bg-shade/60' : '',
                      i === active && byKey ? 'outline-2 -outline-offset-2 outline-link' : '',
                    ].join(' ')}
                  >
                    <span className="font-medium">{o.label}</span>
                    <span className="text-right text-[13px] whitespace-nowrap text-ink-2 tabular-nums">{o.detail}</span>
                    <span className="self-center">{on && <Icon name="check" className="size-[18px]" />}</span>
                    {o.line && <span className="col-span-2 text-[13px] leading-snug text-ink-2">{o.line}</span>}
                  </li>
                );
              })}
            </ul>
            {footer && (
              <div
                ref={foot}
                data-keeps-escape
                className="shrink-0 border-t border-rule px-[18px] py-2.5"
                onKeyDown={(e) => {
                  if (e.key !== 'Escape' && e.key !== 'Tab') return;
                  e.preventDefault();
                  e.stopPropagation();
                  button.current?.focus();
                  if (e.key === 'Escape') setOpen(false);
                }}
              >
                {footer}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
