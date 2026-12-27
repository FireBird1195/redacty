import { LoadError } from '../types/pdf';
import type { FileKind } from './sniff';

/**
 * Photos and screenshots (JPG, PNG, WebP, HEIC) become a PDF on the device,
 * one picture per page, so the rest of the app (reading the image, boxes,
 * export, checks) works on them exactly as on a scanned PDF.
 *
 * Each picture is decoded by the browser, turned upright using its EXIF
 * orientation, drawn onto a canvas and saved again as JPEG. Saving it again
 * drops everything else the photo file carried: GPS location, camera model,
 * date taken, thumbnails. Only the pixels reach the PDF.
 *
 * HEIC (iPhone photos): Safari decodes it itself. Other browsers get a HEIC
 * decoder (libheif, about 2 MB) that is downloaded from this site only when a
 * HEIC file is opened.
 */

/** Pages are at most A4 (in the picture's own orientation); 300 dots per inch on A4 is plenty for OCR. */
const A4_LONG = 842;
const A4_SHORT = 595;
const MAX_PIXELS_LONG = 3508;

/** Where the picture's pixels come from, so the page can be drawn from it. */
type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };

/** The picture's pixels, upright. Also used to save a photo as a redacted photo (export/photo.ts). */
export async function decodePhoto(bytes: Uint8Array, kind: FileKind): Promise<Decoded> {
  try {
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' });
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  } catch (err) {
    if (kind !== 'heic') throw new LoadError('corrupt', err instanceof Error ? err.message : String(err));
  }
  return decodeHeic(bytes);
}

async function decodeHeic(bytes: Uint8Array): Promise<Decoded> {
  const mod = (await import('libheif-js/libheif-wasm/libheif-bundle.mjs')) as { default: () => HeifModule };
  const libheif = mod.default();
  const decoder = new libheif.HeifDecoder();
  const images = decoder.decode(bytes);
  if (!images.length) throw new LoadError('corrupt', 'no image in the HEIC file');
  const img = images[0];
  const width = img.get_width();
  const height = img.get_height();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const data = ctx.createImageData(width, height);
  await new Promise<void>((resolve, reject) =>
    img.display(data, (out) => (out ? resolve() : reject(new LoadError('corrupt', 'HEIC could not be decoded')))),
  );
  ctx.putImageData(data, 0, 0);
  for (const i of images) i.free?.();
  return {
    source: canvas,
    width,
    height,
    close: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

interface HeifImage {
  get_width(): number;
  get_height(): number;
  display(data: ImageData, cb: (out: ImageData | null) => void): void;
  free?: () => void;
}
interface HeifModule {
  HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] };
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new LoadError('unknown', 'could not encode image'))),
      'image/jpeg',
      0.92,
    ),
  );
}

/** Makes a PDF with one page: the picture. Also says how many pixels the picture has, the right way up. */
export async function imageToPdf(bytes: Uint8Array, kind: FileKind, signal?: AbortSignal): Promise<{ pdf: Uint8Array; pixels: { width: number; height: number } }> {
  const { PDFDocument } = await import('@cantoo/pdf-lib');
  const pdf = await PDFDocument.create({ updateMetadata: false });
  if (signal?.aborted) throw new LoadError('cancelled');
  const img = await decodePhoto(bytes, kind);
  const pixels = { width: img.width, height: img.height };
  try {
    const k = Math.min(1, MAX_PIXELS_LONG / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * k));
    canvas.height = Math.max(1, Math.round(img.height * k));
    const ctx = canvas.getContext('2d')!;
    // Transparent parts of a PNG become white paper, not black.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.source, 0, 0, canvas.width, canvas.height);
    const jpeg = await toJpeg(canvas);
    canvas.width = 0;
    canvas.height = 0;
    const embedded = await pdf.embedJpg(jpeg);
    const landscape = img.width > img.height;
    const [maxW, maxH] = landscape ? [A4_LONG, A4_SHORT] : [A4_SHORT, A4_LONG];
    const s = Math.min(maxW / img.width, maxH / img.height);
    const w = img.width * s;
    const h = img.height * s;
    pdf.addPage([w, h]).drawImage(embedded, { x: 0, y: 0, width: w, height: h });
  } finally {
    img.close();
  }
  return { pdf: await pdf.save({ useObjectStreams: false }), pixels };
}
