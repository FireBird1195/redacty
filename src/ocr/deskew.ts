/**
 * Straightening tilted scans before OCR.
 *
 * A phone photo or a crooked scan tilts every line of text by the same small
 * angle, and the OCR engine reads tilted lines worse. To find the angle, we
 * take the dark pixels and try angles from -10° to +10°: at the right angle,
 * the pixels pile up into sharp rows (one per line of text) with white gaps
 * between, so the row counts vary the most. Then the image is turned back by
 * that angle.
 *
 * Small tilts (under half a degree) are left alone: the engine copes, and
 * turning the image would only soften it.
 */
const MAX_ANGLE = 10;
const STEP = 0.25;
const MIN_ANGLE = 0.5;
const MAX_POINTS = 40_000;

/**
 * The tilt of the text in degrees (positive: lines go down to the right, with
 * y pointing down), or 0 when the page looks straight or has too little text.
 * `rgba` is canvas image data, `width` x `height` pixels.
 */
export function estimateSkew(rgba: Uint8ClampedArray, width: number, height: number): number {
  // Dark pixels, sampled on a grid so big pages stay quick.
  const stride = Math.max(1, Math.round(Math.max(width, height) / 700));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const i = (y * width + x) * 4;
      const luma = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      if (luma < 120) {
        xs.push(x - width / 2);
        ys.push(y - height / 2);
      }
    }
  }
  if (xs.length < 200) return 0;
  const keep = Math.max(1, Math.ceil(xs.length / MAX_POINTS));
  const bin = Math.max(1, stride);
  const sharpness = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    const sin = Math.sin(t);
    const cos = Math.cos(t);
    const rows = new Map<number, number>();
    for (let k = 0; k < xs.length; k += keep) {
      const row = Math.round((ys[k] * cos - xs[k] * sin) / bin);
      rows.set(row, (rows.get(row) ?? 0) + 1);
    }
    let sum = 0;
    for (const n of rows.values()) sum += n * n;
    return sum;
  };
  let best = 0;
  let bestScore = sharpness(0);
  const straight = bestScore;
  for (let deg = -MAX_ANGLE; deg <= MAX_ANGLE + 1e-9; deg += STEP) {
    const s = sharpness(deg);
    if (s > bestScore) {
      best = deg;
      bestScore = s;
    }
  }
  // Only trust a clear winner.
  if (Math.abs(best) < MIN_ANGLE || bestScore < straight * 1.1) return 0;
  return Math.round(best * 100) / 100;
}

/** Where a point of the straightened image was in the original (both centred on the same middle). */
export function unrotatePoint(u: number, v: number, cx: number, cy: number, deg: number): [number, number] {
  const t = (deg * Math.PI) / 180;
  const x = (u - cx) * Math.cos(t) - (v - cy) * Math.sin(t);
  const y = (u - cx) * Math.sin(t) + (v - cy) * Math.cos(t);
  return [x + cx, y + cy];
}
