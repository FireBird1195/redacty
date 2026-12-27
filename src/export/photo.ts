/**
 * Redacts photos without going through a PDF: the photo is decoded, drawn
 * upright onto a canvas, the boxes are painted into the pixels, and the
 * canvas is saved as a new file. Used to give a photo back as a photo, and to
 * lay photos out on the pages of a PDF (combinedPdf.ts).
 */
import { toCanvasPixels } from '../geometry/coords';
import { decodePhoto } from '../pdf/fromImages';
import { sniffKind } from '../pdf/sniff';
import type { Rotation } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';
import { FORMATS, type ExportProgress, type ExportResult, type VerificationCheck, type VerificationResult } from '../types/export';
import { burnRedactions, makeGrey, mostlyBlack } from './burn';
import { confirmBurned, ExportError, MAX_EXPORT_PIXELS } from './exportPipeline';
import { tidyFileName } from './outputName';
import { extraParts, onlyPicture, type PictureFormat } from './pictureBytes';

/** A photo and what to do to it. Boxes are fractions of the upright photo, before any turn. */
export interface PhotoToRedact {
  file: File;
  boxes: NormalizedRect[];
  rotation: Rotation;
  grey?: boolean;
}

/** Close to what a phone camera saves, and the same as the "Print" PDF. */
const JPEG_QUALITY = 0.92;

export const stopIfCancelled = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new ExportError('Export cancelled', 'cancelled');
};

export interface RedactedCanvas {
  canvas: HTMLCanvasElement;
  /** The painted boxes, in the canvas's pixels. */
  pixelRects: NormalizedRect[];
  /** Made smaller than the photo, so the browser can hold it. */
  shrunk: boolean;
}

/**
 * The photo with its boxes painted in and checked. `room` is the most pixels
 * it may have for its shape (width / height known only after decoding).
 * The caller frees the canvas.
 */
export async function drawRedacted(
  photo: PhotoToRedact,
  name: string,
  room: (aspect: number) => { width: number; height: number } | null,
  signal?: AbortSignal,
): Promise<RedactedCanvas> {
  const bytes = new Uint8Array(await photo.file.arrayBuffer());
  stopIfCancelled(signal);
  const img = await decodePhoto(bytes, sniffKind(bytes, photo.file.name)).catch((err: unknown) => {
    throw new ExportError(`${name} could not be read: ${err instanceof Error ? err.message : String(err)}`, 'render-failed');
  });
  const canvas = document.createElement('canvas');
  try {
    stopIfCancelled(signal);
    const sideways = photo.rotation === 90 || photo.rotation === 270;
    const [w, h] = sideways ? [img.height, img.width] : [img.width, img.height];
    const most = room(w / h);
    const limit = Math.sqrt(MAX_EXPORT_PIXELS / (w * h));
    const asked = Math.min(1, most ? Math.max(most.width / w, most.height / h) : 1);
    const scale = Math.min(limit, asked);
    canvas.width = Math.max(1, Math.floor(w * scale));
    canvas.height = Math.max(1, Math.floor(h * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new ExportError(`Your device could not create an image for ${name}`, 'render-failed');
    // See-through parts become white paper, as in the editor. It also wipes
    // any colour hidden under fully see-through pixels.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    const [dw, dh] = sideways ? [canvas.height, canvas.width] : [canvas.width, canvas.height];
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((photo.rotation * Math.PI) / 180);
    ctx.drawImage(img.source, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();

    if (photo.grey) makeGrey(ctx);

    const page = { index: 0, widthPt: dw, heightPt: dh, rotation: photo.rotation };
    const pixelRects = photo.boxes.map((r) => toCanvasPixels(r, page, 1));
    burnRedactions(ctx, pixelRects);
    confirmBurned(ctx, pixelRects, name);
    return { canvas, pixelRects, shrunk: limit < asked };
  } catch (err) {
    freeCanvas(canvas);
    throw err;
  } finally {
    img.close();
  }
}

export function freeCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

/** The canvas as a file holding the picture and nothing else. */
export async function encodeCanvas(canvas: HTMLCanvasElement, format: PictureFormat, quality = JPEG_QUALITY): Promise<Uint8Array> {
  const { mime } = FORMATS[format];
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
  if (!blob || blob.type !== mime) throw new ExportError('Your browser could not save the picture', 'render-failed');
  return onlyPicture(new Uint8Array(await blob.arrayBuffer()), format);
}

/** The room a photo of this shape has when its longer side is limited. */
const within = (longest = Infinity, aspect: number) =>
  Number.isFinite(longest) ? { width: longest * Math.min(1, aspect), height: longest * Math.min(1, 1 / aspect) } : null;

/** The size a photo comes out at, in pixels. */
export function photoPixels(size: { width: number; height: number }, longest = Infinity): { width: number; height: number } {
  const scale = Math.min(1, Math.sqrt(MAX_EXPORT_PIXELS / (size.width * size.height)), longest / Math.max(size.width, size.height));
  return { width: Math.max(1, Math.floor(size.width * scale)), height: Math.max(1, Math.floor(size.height * scale)) };
}

export interface PhotoExportOptions {
  photo: PhotoToRedact;
  format: PictureFormat;
  /** Most pixels on the longer side. */
  longest?: number;
  outputName?: string;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

/** One photo in, one redacted photo out, at the photo's own size unless asked for less. Like the PDF export, it never hands over an unchecked file. */
export async function exportRedactedPhoto(o: PhotoExportOptions): Promise<ExportResult> {
  const step = (phase: ExportProgress['phase'], done: number) => {
    stopIfCancelled(o.signal);
    o.onProgress?.({ phase, done, total: 1 });
  };
  step('rendering', 0);
  const { canvas, pixelRects, shrunk } = await drawRedacted(o.photo, 'This photo', (aspect) => within(o.longest, aspect), o.signal);
  const { width, height } = canvas;
  let bytes: Uint8Array;
  try {
    step('building', 1);
    bytes = await encodeCanvas(canvas, o.format);
  } finally {
    freeCanvas(canvas);
  }
  step('verifying', 1);
  const verification = await verifyPhoto(bytes, o.format, { width, height }, pixelRects);
  stopIfCancelled(o.signal);
  if (!verification.passed) {
    const failed = verification.checks.filter((c) => !c.passed).map((c) => c.label).join('; ');
    throw new ExportError(`The redacted photo failed its safety checks: ${failed}`, 'verification-failed');
  }
  return {
    bytes,
    format: o.format,
    fileName: tidyFileName(o.outputName ?? '', o.format),
    pageCount: 1,
    minDpi: Infinity,
    ...(shrunk ? { shrunkTo: { width, height } } : {}),
    verification,
  };
}

/** Opens the finished file as a stranger would, and lists what is in it. */
export async function verifyPhoto(bytes: Uint8Array, format: PictureFormat, size: { width: number; height: number }, pixelRects: NormalizedRect[]): Promise<VerificationResult> {
  const checks: VerificationCheck[] = [];
  const add = (id: VerificationCheck['id'], label: string, passed: boolean, detail: string) => checks.push({ id, label, passed, detail: passed ? undefined : detail });
  const opens = `The redacted photo opens correctly as a ${FORMATS[format].name}`;
  const canvas = document.createElement('canvas');
  try {
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: FORMATS[format].mime }));
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    add('opens', opens, true, '');
    add('page-sizes', 'It is the right size and the right way up', canvas.width === size.width && canvas.height === size.height, `Found ${canvas.width} × ${canvas.height}`);
    add('boxes', 'Every box is solid black in the saved file', mostlyBlack(ctx, pixelRects), 'A box is not black');
  } catch (err) {
    add('opens', opens, false, String(err));
    return { passed: false, checks };
  } finally {
    freeCanvas(canvas);
  }
  let extra: string[];
  try {
    extra = extraParts(bytes, format);
  } catch (err) {
    extra = [String(err)];
  }
  const after = extra.filter((p) => p === 'after the end');
  const details = extra.filter((p) => p !== 'after the end');
  add('no-metadata', "The photo's location, camera, dates and thumbnail were not carried over", details.length === 0, `Found: ${details.join(', ')}`);
  add('no-active-content', 'Nothing is attached after the picture', after.length === 0, 'Extra data after the picture');
  return { passed: checks.every((c) => c.passed), checks };
}
