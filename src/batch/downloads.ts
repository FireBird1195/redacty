/**
 * Downloads every redacted file in one go: one at a time through the same
 * export and the same checks as a single file, then out as separate files, a
 * zip, or into a folder the person picks.
 */
import { holdBackground } from '../state/backgroundGate';
import { formatOf } from '../export/outputName';
import { layOut, type PageSetup } from '../export/pageSetup';
import { FORMATS, PHOTO_LONGEST, type ExportQuality, type PhotoSize } from '../types/export';
import type { Batch } from './Batch';
import { makeFile, pagesToExport, shapeOf, type PageRef } from './makeFile';
import type { BatchFile } from './types';

const MB = 1024 * 1024;
/** Up to this many files, and this much, come as separate files. Above either, one zip. */
export const MOST_SEPARATE = 5;
export const MOST_SEPARATE_BYTES = 50 * MB;

export type Way = 'separate' | 'zip' | 'folder';

/**
 * A page comes out as a picture, so a busy page is bigger than a sparse one.
 * Its small preview is the same picture, smaller: these are how many times
 * bigger the finished page was, over text pages, scans and photos. Only used
 * to say "about 9 MB" and to choose the zip.
 */
const TIMES_PREVIEW: Record<ExportQuality, number> = { smallest: 5, standard: 10, high: 19, print: 29 };
/** For a page with no preview yet: a full page of text. */
const USUAL_PREVIEW = 16 * 1024;

/** A photo saved as a photo stays about its own size, unless it came in a tighter format than JPG. */
const SMALL_KINDS = /\.(hei[cf]|webp)$/i;

type Finder = Pick<Batch, 'file'>;

/** How big one PDF of these pages will be, more or less. A page drawn half the size takes about half the room. */
export function estimatePdf(batch: Finder, pages: PageRef[], quality: ExportQuality, setup: PageSetup): number {
  const files = pages.map((p) => batch.file(p.id)!);
  const shapes = pages.map((p, i) => shapeOf(files[i], p.page));
  const places = layOut(shapes, setup).flatMap((s) => s.places);
  return pages.reduce((n, _, i) => {
    const area = (places[i].width * places[i].height) / (shapes[i].width * shapes[i].height);
    return n + (files[i].preview?.bytes ?? USUAL_PREVIEW) * TIMES_PREVIEW[quality] * area;
  }, 0);
}

function photoBytes(f: BatchFile, size: PhotoSize): number {
  const full = f.source.size * (SMALL_KINDS.test(f.name) ? 2 : 1);
  const share = f.pixels ? Math.min(1, PHOTO_LONGEST[size] / Math.max(f.pixels.width, f.pixels.height)) : 1;
  return full * share * share;
}

/** The same for each file on its own, added up. */
export const estimateBytes = (batch: Finder, files: BatchFile[], o: { quality: ExportQuality; setup: PageSetup; photosAsPdf?: boolean; photoSize?: PhotoSize }) =>
  files.reduce((n, f) => n + (formatOf(f, o.photosAsPdf) === 'pdf' ? (f.info ? estimatePdf(batch, pagesToExport(f), o.quality, o.setup) : 0) : photoBytes(f, o.photoSize ?? 'full')), 0);

export function sizeLabel(bytes: number): string {
  const mb = bytes / MB;
  return mb < 1 ? 'less than 1 MB' : `about ${Math.round(mb)} MB`;
}

export const wayFor = (files: number, bytes: number): Way => (files > MOST_SEPARATE || bytes > MOST_SEPARATE_BYTES ? 'zip' : 'separate');

/** Won't open: locked, or damaged. */
export const isStuck = (f: BatchFile) => !!f.problem;
/** Not read yet, or "Redact all files" hasn't reached it. */
export const isWaiting = (f: BatchFile) => !f.problem && (!f.info || f.bulk === 'waiting');
export const isBare = (f: BatchFile) => f.redactions.present.boxes.length === 0;
/** Boxes were added for the person, and they haven't looked since. */
export const isUnseen = (f: BatchFile) => !f.looked && !isBare(f);

/**
 * The files ticked to begin with, when each comes back on its own: the ones
 * with something blacked out that haven't been downloaded yet. If that's none
 * of them, all that were redacted; failing that, every file that opens.
 */
export function usualPick(all: BatchFile[]): BatchFile[] {
  const open = all.filter((f) => !isStuck(f));
  const redacted = open.filter((f) => !isBare(f));
  const fresh = redacted.filter((f) => !f.saved);
  return fresh.length ? fresh : redacted.length ? redacted : open;
}

/** Saves one file through the browser's downloads. The link is released a minute later. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type DirectoryPicker = (o: { mode: 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>;
const picker = () => (globalThis as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
/** Only some browsers can save into a folder (not Safari or Firefox). */
export const canSaveToFolder = () => typeof picker() === 'function';
/** Null when the person closed the browser's own folder window. */
export async function pickFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await picker()!({ mode: 'readwrite', id: 'redacty' });
  } catch {
    return null;
  }
}

/** Writes into the folder without ever replacing a file that is already there. */
export async function writeToFolder(folder: FileSystemDirectoryHandle, name: string, bytes: Uint8Array) {
  const [, base, end] = /^(.*?)(\.[^.]*)?$/.exec(name)!;
  let free = name;
  for (let n = 2; await exists(folder, free); n++) free = `${base} (${n})${end ?? ''}`;
  const out = await (await folder.getFileHandle(free, { create: true })).createWritable();
  await out.write(bytes as BufferSource);
  await out.close();
}

async function exists(folder: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await folder.getFileHandle(name);
    return true;
  } catch (err) {
    return (err as { name?: string }).name !== 'NotFoundError';
  }
}

export interface Outcome {
  saved: string[];
  failed: { id: string; why: string }[];
  /** How many zip files it took. */
  zips: number;
  /** Kept so a download the browser blocked can be started again. Empty for a folder or a very large set. */
  again: { blob: Blob; name: string }[];
}

export interface Job {
  batch: Batch;
  files: BatchFile[];
  names: string[];
  quality: ExportQuality;
  setup: PageSetup;
  /** Make PDFs of photos too, instead of giving them back as photos. */
  photosAsPdf?: boolean;
  photoSize?: PhotoSize;
  grey?: boolean;
  /** Locks the PDFs. */
  password?: string;
  way: Way;
  folder?: FileSystemDirectoryHandle;
  signal: AbortSignal;
  /** Which file is being made, from 0, and how far through it is (0 to 1). */
  onProgress: (index: number, within: number) => void;
  /** Largest zip before starting another. */
  partBytes?: number;
}

export async function downloadAll({ batch, files, names, quality, setup, photosAsPdf, photoSize, grey, password, way, folder, signal, onProgress, partBytes }: Job): Promise<Outcome> {
  // The PDF writer is only needed now, so it's downloaded now.
  const { exportBudgetBytes } = await import('../export/exportPipeline');
  const mostInZip = partBytes ?? exportBudgetBytes();
  const release = holdBackground();
  const out: Outcome = { saved: [], failed: [], zips: 0, again: [] };
  let part: { id: string; name: string; input: Blob }[] = [];
  let size = 0;

  const closePart = async (last: boolean) => {
    if (part.length === 0) return;
    const { downloadZip } = await import('client-zip');
    const blob = await downloadZip(part.map(({ name, input }) => ({ name, input }))).blob();
    out.zips++;
    const name = last && out.zips === 1 ? 'redacted-files.zip' : `redacted-files-${out.zips}.zip`;
    const zip = new Blob([blob], { type: 'application/zip' });
    saveBlob(zip, name);
    // One zip can be offered again; keeping several would use up the memory they were split to save.
    out.again = out.zips === 1 && last ? [{ blob: zip, name }] : [];
    for (const p of part) markSaved(p.id);
    part = [];
    size = 0;
  };
  const markSaved = (id: string) => {
    out.saved.push(id);
    batch.markSaved(id);
  };

  try {
    for (let i = 0; i < files.length; i++) {
      if (signal.aborted) break;
      const f = files[i];
      onProgress(i, 0);
      let bytes: Uint8Array;
      try {
        const result = await makeFile(batch, {
          pages: pagesToExport(f),
          format: formatOf(f, photosAsPdf),
          setup,
          quality,
          photoSize,
          grey,
          password,
          outputName: names[i],
          signal,
          onProgress: (p) => onProgress(i, p.phase === 'rendering' ? (0.8 * p.done) / Math.max(1, p.total) : p.phase === 'building' ? 0.85 : 0.9),
        });
        // The export refuses to hand back a file that failed a check; never rely on that alone.
        if (!result.verification.passed) throw new Error('It failed a safety check.');
        bytes = result.bytes;
      } catch (err) {
        if (signal.aborted) break;
        out.failed.push({ id: f.id, why: err instanceof Error ? err.message : 'It could not be made.' });
        continue;
      }
      if (way === 'folder') {
        try {
          await writeToFolder(folder!, names[i], bytes);
          markSaved(f.id);
        } catch {
          out.failed.push({ id: f.id, why: "It couldn't be saved in that folder." });
        }
      } else {
        const blob = new Blob([bytes as BlobPart], { type: FORMATS[formatOf(f, photosAsPdf)].mime });
        if (way === 'separate') {
          saveBlob(blob, names[i]);
          out.again.push({ blob, name: names[i] });
          markSaved(f.id);
          // Browsers drop downloads that start at the very same moment.
          await new Promise((r) => setTimeout(r, 250));
        } else {
          if (size > 0 && size + blob.size > mostInZip) await closePart(false);
          part.push({ id: f.id, name: names[i], input: blob });
          size += blob.size;
        }
      }
    }
    if (!signal.aborted) await closePart(true);
  } finally {
    release();
  }
  return out;
}
