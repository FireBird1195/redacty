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

/** Confirms every pixel inside each box is pure black (used right after burning). */
export function verifyBurned(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, pixelRects: NormalizedRect[]): boolean {
  const { width, height } = ctx.canvas;
  for (const r of pixelRects) {
    const s = snapOutward(r, width, height);
    if (s.width === 0 || s.height === 0) continue;
    const data = ctx.getImageData(s.x, s.y, s.width, s.height).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 0 || data[i + 1] !== 0 || data[i + 2] !== 0 || data[i + 3] !== 255) return false;
    }
  }
  return true;
}
