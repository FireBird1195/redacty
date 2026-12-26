/**
 * Turns whatever the person picked (PDF, Word, photos) into a PDF, in memory,
 * on this device. Used for the file on screen and for the ones waiting.
 */
import { MAX_PAGES } from '../lib/limits';
import { isImageKind, sniffKind } from '../pdf/sniff';
import { validateFileSize } from '../pdf/validate';
import { LoadError } from '../types/pdf';

export interface Source {
  bytes: Uint8Array;
  convertedFrom?: 'photo' | 'word';
  /**
   * One photo: what it can come back as. PNGs stay PNG. Everything else is JPG:
   * no browser can write HEIC, Safari can't write WebP, and JPG opens anywhere.
   */
  photo?: 'jpg' | 'png';
}

const why = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function readSource(files: File[], signal: AbortSignal): Promise<Source> {
  // Check the size before reading, so a huge file is never loaded.
  for (const f of files) validateFileSize(f.size);
  if (files.length > MAX_PAGES) throw new LoadError('too-many-pages');
  const read = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (signal.aborted) throw new LoadError('cancelled');
    read.push({ bytes, kind: sniffKind(bytes, f.name) });
  }
  if (read.length === 1 && read[0].kind === 'docx') {
    const { docxToPdf } = await import('../pdf/fromDocx');
    try {
      return { bytes: await docxToPdf(read[0].bytes, signal), convertedFrom: 'word' };
    } catch (err) {
      if (err instanceof LoadError && err.kind === 'cancelled') throw err;
      throw new LoadError('docx-unreadable', why(err));
    }
  }
  if (read.every((r) => isImageKind(r.kind))) {
    const { imagesToPdf } = await import('../pdf/fromImages');
    try {
      return { bytes: await imagesToPdf(read, signal), convertedFrom: 'photo', photo: read.length > 1 ? undefined : read[0].kind === 'png' ? 'png' : 'jpg' };
    } catch (err) {
      if (err instanceof LoadError && err.kind === 'cancelled') throw err;
      throw new LoadError('image-unreadable', why(err));
    }
  }
  // A PDF, or a file that isn't a picture: the PDF reader decides.
  if (read.length === 1 && read[0].kind !== 'unknown') return { bytes: read[0].bytes };
  throw new LoadError('not-pdf');
}

/** Are these all photos? Told by their first bytes, not their names. */
export async function allPhotos(files: File[]): Promise<boolean> {
  for (const f of files) {
    try {
      if (!isImageKind(sniffKind(new Uint8Array(await f.slice(0, 32).arrayBuffer()), f.name))) return false;
    } catch {
      return false;
    }
  }
  return true;
}
