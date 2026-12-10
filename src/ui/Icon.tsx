/**
 * A small set of line icons drawn for this app on a 24 px grid with 1.5 px
 * strokes, so they all match. Decorative: the button next to them carries the
 * name (aria-label or visible text).
 */
const PATHS = {
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  rotateLeft: 'M3 4v5h5M3.5 9A8.5 8.5 0 1 1 5 15.5',
  rotateRight: 'M21 4v5h-5M20.5 9A8.5 8.5 0 1 0 19 15.5',
  zoomIn: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM21 21l-5.2-5.2M10.5 7.5v6M7.5 10.5h6',
  zoomOut: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM21 21l-5.2-5.2M7.5 10.5h6',
  chevronLeft: 'm15 18-6-6 6-6',
  chevronRight: 'm9 18 6-6-6-6',
  close: 'M18 6 6 18M6 6l12 12',
  pages: 'M8 3h10a1 1 0 0 1 1 1v13M5 6h10a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z',
  review: 'M4 6h16M4 12h10M4 18h7M17 15l2 2 3.5-3.5',
  draw: 'M4 4h16v16H4zM8 10h8v4H8z',
  pointer: 'm5 3 13 7-6 1.5L9.5 18 5 3Z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  file: 'M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7l-4-4ZM14 3v4h4',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  cross: 'M17 7 7 17M7 7l10 10',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}
