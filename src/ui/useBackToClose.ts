import { useEffect, useRef } from 'react';

let leaving = 0;

/**
 * The phone's Back button (or the edge swipe) closes what is open on top,
 * instead of leaving the site and losing the work. Closing it any other way
 * takes the extra step back out of the history again.
 */
export function useBackToClose(onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    window.clearTimeout(leaving);
    const isOurs = () => !!(history.state as { onTop?: boolean } | null)?.onTop;
    if (!isOurs()) history.pushState({ onTop: true }, '');
    const onBack = () => close.current();
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('popstate', onBack);
      // A moment later, so opening it again at once keeps the same step.
      leaving = window.setTimeout(() => isOurs() && history.back());
    };
  }, []);
}
