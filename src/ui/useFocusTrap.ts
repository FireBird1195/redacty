import { useEffect, useRef, type RefObject } from 'react';

/** Open dialogs, newest last. Only the top one handles keys, so a dialog over a dialog closes alone. */
const stack: HTMLElement[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps keyboard focus inside a dialog while it's open, closes it on Escape
 * (when `onEscape` is given), and puts focus back where it was afterwards.
 * Focus starts on `initial` if given, else on the dialog's first control.
 */
export function useFocusTrap(box: RefObject<HTMLElement | null>, opts: { onEscape?: () => void; initial?: RefObject<HTMLElement | null> } = {}) {
  // Read through a ref, so the listener is added once per dialog.
  const escape = useRef(opts.onEscape);
  useEffect(() => {
    escape.current = opts.onEscape;
  });
  const initial = opts.initial;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const before = document.activeElement as HTMLElement | null;
    const first = initial?.current ?? el.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el).focus({ preventScroll: true });

    stack.push(el);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== el) return;
      // An open list inside the dialog closes first.
      if (e.key === 'Escape' && document.activeElement?.hasAttribute('data-keeps-escape')) return;
      if (e.key === 'Escape' && escape.current) {
        e.stopPropagation();
        escape.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const head = items[0];
      const tail = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === head || !el.contains(document.activeElement))) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && (document.activeElement === tail || !el.contains(document.activeElement))) {
        e.preventDefault();
        head.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(el), 1);
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [box, initial]);
}
