import { estimateSkew, unrotatePoint } from './deskew';

/**
 * Image preparation before OCR:
 * - small areas (like a card photo on a page) are enlarged, because the OCR
 *   engine reads best when letters are about 20-30 pixels tall;
 * - tilted scans are turned straight (see deskew.ts).
 *
 * Tried and rejected: stretching contrast. On photocopied cards it made the
 * patterned background as dark as the text and OCR got worse. The engine's
 * own thresholding does better on its own.
 *
 * Returns the canvas to read and a function that maps a word box found on it
 * back to the source canvas's own pixels.
 */
const MIN_SIDE_FOR_NO_UPSCALE = 1600;
const MAX_SIDE = 4000;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PreparedImage {
  canvas: HTMLCanvasElement;
  scale: number;
  /** Degrees the image was turned back by (0 when it was straight). */
  angle: number;
  toSource: (b: Box) => Box;
}

export function prepareForOcr(source: HTMLCanvasElement): PreparedImage {
  const longest = Math.max(source.width, source.height);
  const scale = longest < MIN_SIDE_FOR_NO_UPSCALE ? Math.min(2, MAX_SIDE / longest) : 1;
  let canvas = source;
  if (scale !== 1) {
    canvas = document.createElement('canvas');
    canvas.width = Math.round(source.width * scale);
    canvas.height = Math.round(source.height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }
  const unscale = (b: Box): Box => ({ x0: b.x0 / scale, y0: b.y0 / scale, x1: b.x1 / scale, y1: b.y1 / scale });

  const W = canvas.width;
  const H = canvas.height;
  let angle = 0;
  try {
    const data = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
    angle = estimateSkew(data, W, H);
  } catch {
    angle = 0;
  }
  if (angle === 0) return { canvas, scale, angle, toSource: unscale };

  // Turn it back on a canvas big enough that no corner is cut off.
  const t = (Math.abs(angle) * Math.PI) / 180;
  const W2 = Math.ceil(W * Math.cos(t) + H * Math.sin(t));
  const H2 = Math.ceil(W * Math.sin(t) + H * Math.cos(t));
  const straight = document.createElement('canvas');
  straight.width = W2;
  straight.height = H2;
  const ctx = straight.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W2, H2);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(W2 / 2, H2 / 2);
  ctx.rotate((-angle * Math.PI) / 180);
  ctx.drawImage(canvas, -W / 2, -H / 2);
  if (canvas !== source) {
    canvas.width = 0;
    canvas.height = 0;
  }
  // A box on the straight image is a tilted box on the original: cover all of it.
  const toSource = (b: Box): Box => {
    const corners = [
      [b.x0, b.y0],
      [b.x1, b.y0],
      [b.x0, b.y1],
      [b.x1, b.y1],
    ].map(([u, v]) => {
      const [x, y] = unrotatePoint(u, v, W2 / 2, H2 / 2, angle);
      return [x - (W2 - W) / 2, y - (H2 - H) / 2];
    });
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    return unscale({
      x0: Math.max(0, Math.min(...xs)),
      y0: Math.max(0, Math.min(...ys)),
      x1: Math.min(W, Math.max(...xs)),
      y1: Math.min(H, Math.max(...ys)),
    });
  };
  return { canvas: straight, scale, angle, toSource };
}
