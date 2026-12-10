import type { NormalizedRect } from '../types/redaction';

export type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

/** Smallest box a resize can make, as a fraction of the page. */
const MIN_SIZE = 0.005;

/**
 * New displayed rect after dragging `handle` by (dx, dy), in page fractions.
 * Moving keeps the size and stays on the page; resizing never flips the box
 * inside out and never makes it smaller than MIN_SIZE.
 */
export function adjustRect(r: NormalizedRect, handle: Handle, dx: number, dy: number): NormalizedRect {
  if (handle === 'move') {
    return {
      x: Math.min(1 - r.width, Math.max(0, r.x + dx)),
      y: Math.min(1 - r.height, Math.max(0, r.y + dy)),
      width: r.width,
      height: r.height,
    };
  }
  let x1 = r.x;
  let y1 = r.y;
  let x2 = r.x + r.width;
  let y2 = r.y + r.height;
  if (handle === 'nw' || handle === 'sw') x1 = Math.min(x2 - MIN_SIZE, Math.max(0, x1 + dx));
  if (handle === 'ne' || handle === 'se') x2 = Math.max(x1 + MIN_SIZE, Math.min(1, x2 + dx));
  if (handle === 'nw' || handle === 'ne') y1 = Math.min(y2 - MIN_SIZE, Math.max(0, y1 + dy));
  if (handle === 'sw' || handle === 'se') y2 = Math.max(y1 + MIN_SIZE, Math.min(1, y2 + dy));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}
