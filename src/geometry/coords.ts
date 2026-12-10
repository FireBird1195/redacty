/**
 * Coordinate transformations: the most safety-critical maths in Redacty.
 * A box that ends up a few points away from where the user drew it is a
 * silent leak, so every function here is small, pure and unit tested.
 *
 * Four coordinate spaces:
 *
 * 1. PDF user space: points (1/72 inch), origin BOTTOM-left, y grows UP,
 *    possibly offset (a page's visible area can start at e.g. x = 36).
 *    This is what PDF.js text extraction reports (Phase 4).
 * 2. Normalised unrotated (STORED): fractions 0..1, origin top-left, y down,
 *    on the page as stored, before /Rotate.
 * 3. Normalised displayed: fractions 0..1 of the page as the user sees it,
 *    after /Rotate. This is what the pointer gives us on screen.
 * 4. Pixels: displayed space multiplied by a canvas or CSS size. Never stored.
 *
 * Zoom, scrolling, window size and device pixel ratio all live in step 4 only,
 * which is why none of them can move a stored box.
 */
import type { NormalizedRect } from '../types/redaction';
import type { PageInfo, Rotation } from '../types/pdf';

export interface Point {
  x: number;
  y: number;
}

/**
 * Unrotated -> displayed, for a page rotated clockwise by `rotation` degrees
 * (PDF /Rotate is clockwise). Example for 90 degrees: the stored top-left
 * corner (0,0) ends up at the displayed top-right corner (1,0).
 */
export function toDisplayedPoint(p: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 0:
      return { x: p.x, y: p.y };
    case 90:
      return { x: 1 - p.y, y: p.x };
    case 180:
      return { x: 1 - p.x, y: 1 - p.y };
    case 270:
      return { x: p.y, y: 1 - p.x };
  }
}

/** Displayed -> unrotated. The exact inverse of toDisplayedPoint. */
export function toUnrotatedPoint(p: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 0:
      return { x: p.x, y: p.y };
    case 90:
      return { x: p.y, y: 1 - p.x };
    case 180:
      return { x: 1 - p.x, y: 1 - p.y };
    case 270:
      return { x: 1 - p.y, y: p.x };
  }
}

/** Builds a rect from any two opposite corners (the user may drag in any direction). */
export function rectFromPoints(a: Point, b: Point): NormalizedRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

function mapRect(r: NormalizedRect, map: (p: Point) => Point): NormalizedRect {
  return rectFromPoints(map({ x: r.x, y: r.y }), map({ x: r.x + r.width, y: r.y + r.height }));
}

export const toDisplayedRect = (r: NormalizedRect, rotation: Rotation) => mapRect(r, (p) => toDisplayedPoint(p, rotation));
export const toUnrotatedRect = (r: NormalizedRect, rotation: Rotation) => mapRect(r, (p) => toUnrotatedPoint(p, rotation));

/** Keeps a rect inside the page (a drag can end outside it). */
export function clampRect(r: NormalizedRect): NormalizedRect {
  const x1 = Math.max(0, Math.min(1, r.x));
  const y1 = Math.max(0, Math.min(1, r.y));
  const x2 = Math.max(0, Math.min(1, r.x + r.width));
  const y2 = Math.max(0, Math.min(1, r.y + r.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/**
 * Screen pointer position -> normalised displayed point.
 * `box` is the page element's on-screen rectangle (getBoundingClientRect),
 * which already accounts for zoom and scrolling. Device pixel ratio does not
 * matter here because both values are in CSS pixels.
 */
export function clientToDisplayed(clientX: number, clientY: number, box: { left: number; top: number; width: number; height: number }): Point {
  return { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
}

/**
 * PDF user-space rectangle (as reported by PDF.js for text, origin bottom-left)
 * -> normalised unrotated rect. `view` is the page's visible box [x1, y1, x2, y2].
 */
export function pdfRectToNormalized(
  pdf: { left: number; bottom: number; right: number; top: number },
  view: [number, number, number, number],
): NormalizedRect {
  const [vx1, vy1, vx2, vy2] = view;
  const w = vx2 - vx1;
  const h = vy2 - vy1;
  return rectFromPoints(
    { x: (pdf.left - vx1) / w, y: (vy2 - pdf.top) / h },
    { x: (pdf.right - vx1) / w, y: (vy2 - pdf.bottom) / h },
  );
}

/**
 * Stored rect -> pixel rect on a canvas rendered with the page's rotation
 * applied, `scale` canvas pixels per PDF point. This is how export (Phase 5)
 * will know exactly which pixels to paint black.
 */
export function toCanvasPixels(r: NormalizedRect, page: PageInfo, scale: number): NormalizedRect {
  const sideways = page.rotation === 90 || page.rotation === 270;
  const w = (sideways ? page.heightPt : page.widthPt) * scale;
  const h = (sideways ? page.widthPt : page.heightPt) * scale;
  const d = toDisplayedRect(r, page.rotation);
  return { x: d.x * w, y: d.y * h, width: d.width * w, height: d.height * h };
}
