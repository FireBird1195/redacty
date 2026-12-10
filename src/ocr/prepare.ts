/**
 * Image preparation before OCR: small areas (like a card photo on a page)
 * are enlarged, because the OCR engine reads best when letters are about
 * 20-30 pixels tall.
 *
 * Tried and rejected: stretching contrast. On photocopied cards it made the
 * patterned background as dark as the text and OCR got worse. The engine's
 * own thresholding does better on its own.
 *
 * Returns a new canvas and the factor it was enlarged by, so word positions
 * can be mapped back to the page.
 */
const MIN_SIDE_FOR_NO_UPSCALE = 1600;
const MAX_SIDE = 4000;

export function prepareForOcr(source: HTMLCanvasElement): { canvas: HTMLCanvasElement; scale: number } {
  const longest = Math.max(source.width, source.height);
  const scale = longest < MIN_SIDE_FOR_NO_UPSCALE ? Math.min(2, MAX_SIDE / longest) : 1;
  // Big enough already: use it as it is rather than holding a second copy in memory.
  if (scale === 1) return { canvas: source, scale };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, scale };
}
