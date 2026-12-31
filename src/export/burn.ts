import type { NormalizedRect } from '../types/redaction';

/**
 * Turns a box (in canvas pixels, possibly fractional) into whole pixels,
 * rounding OUTWARD and adding a safety margin.
 *
 * Why: if a box edge falls at pixel 103.4 and we filled from 103, pixel 103
 * would be only partly covered and anti-aliased text in it could stay faintly
 * visible. Rounding outward means every pixel the box touches becomes black.
 */
export function snapOutward(r: NormalizedRect, canvasWidth: number, canvasHeight: number, marginPx = 1) {
  const x1 = Math.max(0, Math.floor(r.x - marginPx));
  const y1 = Math.max(0, Math.floor(r.y - marginPx));
  const x2 = Math.min(canvasWidth, Math.ceil(r.x + r.width + marginPx));
  const y2 = Math.min(canvasHeight, Math.ceil(r.y + r.height + marginPx));
  return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) };
}

/**
 * Paints boxes into the page image. This is the moment information is
 * destroyed: the pixels underneath are overwritten, not hidden.
 */
export function burnRedactions(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, pixelRects: NormalizedRect[]) {
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000000';
  for (const r of pixelRects) {
    const s = snapOutward(r, width, height);
    if (s.width > 0 && s.height > 0) ctx.fillRect(s.x, s.y, s.width, s.height);
  }
  ctx.restore();
}

/**
 * How far from pure black a pixel may read and still count as black. Some
 * browsers add faint random noise whenever a page reads pixels back, to stop
 * fingerprinting (Safari 26 by default, Brave, and others), so a filled box
 * can read as 0-20 instead of exactly 0. Anything left unburned still fails:
 * paper and backgrounds read near 255, and coloured text well above this.
 */
export const BLACK_TOLERANCE = 48;

function nearBlack(d: Uint8ClampedArray, i: number) {
  return d[i] <= BLACK_TOLERANCE && d[i + 1] <= BLACK_TOLERANCE && d[i + 2] <= BLACK_TOLERANCE && d[i + 3] >= 255 - BLACK_TOLERANCE;
}

/** Confirms every pixel inside each box reads as black (used right after burning). */
export function verifyBurned(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, pixelRects: NormalizedRect[]): boolean {
  const { width, height } = ctx.canvas;
  for (const r of pixelRects) {
    const s = snapOutward(r, width, height);
    if (s.width === 0 || s.height === 0) continue;
    const data = ctx.getImageData(s.x, s.y, s.width, s.height).data;
    for (let i = 0; i < data.length; i += 4) if (!nearBlack(data, i)) return false;
  }
  return true;
}

/**
 * How far into a box a JPG can carry the colour around it. Its compression
 * works on squares of up to 16 pixels, so nothing further in than that is
 * touched. (Measured in Chrome, 31 Dec 2026: up to 163 at the edge, 48 at 4
 * pixels in, and 0 from 16 on.)
 */
const JPEG_REACH = 16;

/**
 * A looser look at a saved JPG, opened again: its compression can leave a
 * slight shadow of a bright neighbour just inside a box's edge, so each box is
 * judged as a whole there. Further in, every pixel must be black. (Every pixel
 * was already checked before saving.)
 */
export function mostlyBlack(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, pixelRects: NormalizedRect[]): boolean {
  const { width, height } = ctx.canvas;
  return pixelRects.every((r) => {
    const s = snapOutward(r, width, height);
    if (s.width === 0 || s.height === 0) return true;
    const data = ctx.getImageData(s.x, s.y, s.width, s.height).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += Math.max(data[i], data[i + 1], data[i + 2]);
    for (let y = JPEG_REACH; y < s.height - JPEG_REACH; y++) {
      for (let x = JPEG_REACH; x < s.width - JPEG_REACH; x++) if (!nearBlack(data, (y * s.width + x) * 4)) return false;
    }
    return sum / (data.length / 4) <= BLACK_TOLERANCE;
  });
}

/**
 * Whether this browser lets the page read back what it drew, closely enough
 * to check a box. Some privacy settings (Firefox's resist-fingerprinting mode,
 * for one) hand back blank or random pixels instead; then no box can ever be
 * confirmed, and the user deserves to be told why.
 */
export function canCheckPixels(): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 8, 8);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 4, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const i = (y * 8 + x) * 4;
        const black = nearBlack(d, i);
        if ((x < 4) !== black) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** Takes the colour out of everything drawn so far. Runs before the boxes are painted, so they are always the last thing on the page. */
export function makeGrey(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Keeps how light each pixel is, and takes its saturation from the grey.
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
