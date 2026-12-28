/** The room a page gets, in CSS pixels: the same for every file, and for the stand-in shown while one opens. */
import type { CSSProperties } from 'react';

/** Widest a page gets at 100% zoom on large screens. */
export const MAX_FIT_WIDTH = 880;
/** On each side of the page. */
export const SIDE_PADDING = 16;

/** Narrower than this (phones) a page simply fills the width. `STAND_IN` below says the same in CSS. */
const ROOMY = 600;
/** Tallest a page gets for the width it has: an A4 sheet. A long screenshot or a receipt is narrower instead. */
const TALLEST = 1.42;
/** But never narrower than a phone, or a very long screenshot couldn't be read. */
const NARROWEST = 360;
/** Most a small photo is enlarged. Beyond this it's only blur. */
const MOST_ENLARGED = 1.5;

type Size = { width: number; height: number };

/** How wide a page is at 100% zoom, in a column this wide. `photo`: how many pixels across it is, if it's a photo. */
export function pageWidth(size: Size, column: number, photo = Infinity): number {
  if (column + SIDE_PADDING * 2 < ROOMY) return column;
  const byHeight = (column * TALLEST * size.width) / size.height;
  return Math.min(column, Math.max(NARROWEST, byHeight), photo * MOST_ENLARGED);
}

/** The same size in CSS, for the stand-in: it's on screen before anything has been measured. */
export const STAND_IN = 'w-[var(--full)] @min-[600px]:w-[var(--fit)]';
export function standInWidths(aspect: number, zoom: number, photo?: number): CSSProperties {
  const column = `min(100cqw - ${SIDE_PADDING * 2}px, ${MAX_FIT_WIDTH}px)`;
  const fit = [column, `max(${NARROWEST}px, ${column} * ${TALLEST * aspect})`, ...(photo ? [`${photo * MOST_ENLARGED}px`] : [])];
  return { '--full': `calc(${column} * ${zoom})`, '--fit': `calc(min(${fit.join(', ')}) * ${zoom})` } as CSSProperties;
}

/** A photo's pixels across, the way up it's shown. */
export const photoAcross = (pixels: Size | undefined, rotation: number) => (pixels && (rotation % 180 ? pixels.height : pixels.width));
