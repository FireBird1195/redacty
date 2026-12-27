/** How dark the page gets behind an open window on a phone. */
export const BEHIND = 'max-ed:bg-night/55';

/**
 * Phones: goes just before anything that opens over the page. It darkens the
 * page a little, and a tap on it closes what is open and does nothing else.
 */
export function Backdrop({ onClose, className = 'z-30' }: { onClose: () => void; className?: string }) {
  return <div aria-hidden data-testid="backdrop" onClick={onClose} className={`fade-in fixed inset-0 ed:hidden ${BEHIND} ${className}`} />;
}
