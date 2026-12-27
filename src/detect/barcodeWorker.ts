/// <reference lib="webworker" />
/**
 * The barcode reader's own thread, so checking pages never holds up a tap.
 * It sees only the pictures the page sends it, and sends nothing anywhere.
 */
import { readPicture, type Code } from './barcodeReader';

export interface ToBarcodeWorker {
  id: number;
  picture: ImageBitmap;
  base: string;
}
export type FromBarcodeWorker = { id: number; codes: Code[] } | { id: number; message: string };

const post = (m: FromBarcodeWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

function whiteCanvas(w: number, h: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  return canvas;
}

self.onmessage = async ({ data }: MessageEvent<ToBarcodeWorker>) => {
  const { id, picture, base } = data;
  try {
    post({ id, codes: await readPicture(picture, base, whiteCanvas) });
  } catch (err) {
    post({ id, message: err instanceof Error ? err.message : String(err) });
  } finally {
    picture.close();
  }
};
