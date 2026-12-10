import type { PageInfo } from '../types/pdf';

/**
 * Screen geometry helpers.
 *
 * Mental model: a PDF page has a fixed size in points (A4 is 595 x 842).
 * On screen we choose a CSS width for it, then draw it into a canvas with
 * more real pixels than CSS pixels on high-density screens, so text stays sharp.
 * None of these numbers are stored with redactions; they are recomputed
 * whenever zoom, window size or device changes.
 */

/** Size of the page as displayed, after applying its /Rotate. */
export function displayedSizePt(page: PageInfo): { width: number; height: number } {
  const sideways = page.rotation === 90 || page.rotation === 270;
  return sideways
    ? { width: page.heightPt, height: page.widthPt }
    : { width: page.widthPt, height: page.heightPt };
}

/**
 * Scale (CSS pixels per PDF point) at which the page fills the available width.
 * Every page gets the same CSS width at a given zoom, so a document that mixes
 * A4 and A3 pages still scrolls as a tidy column.
 */
export function fitWidthScale(page: PageInfo, availableCssWidth: number): number {
  const { width } = displayedSizePt(page);
  if (width <= 0 || availableCssWidth <= 0) return 1;
  return availableCssWidth / width;
}

/**
 * Pixel density for the canvas backing store. Uses the device pixel ratio for
 * sharpness, but lowers it if the canvas would exceed maxPixels (memory guard,
 * important on phones).
 */
export function canvasPixelRatio(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  maxPixels: number,
): number {
  const dpr = Math.max(1, devicePixelRatio || 1);
  const area = cssWidth * cssHeight * dpr * dpr;
  if (area <= maxPixels) return dpr;
  return Math.max(0.25, Math.sqrt(maxPixels / (cssWidth * cssHeight)));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
