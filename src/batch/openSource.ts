/**
 * Turns whatever the person picked (PDF, Word, photos) into a PDF, in memory,
 * on this device. Used for the file on screen and for the ones waiting.
 */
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
  /** Its size in pixels, the right way up. */
  pixels?: { width: number; height: number };
}

const why = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function readSource(file: File, signal: AbortSignal): Promise<Source> {
  // Check the size before reading, so a huge file is never loaded.
  validateFileSize(file.size);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (signal.aborted) throw new LoadError('cancelled');
  const kind = sniffKind(bytes, file.name);
  if (kind === 'docx') {
    const { docxToPdf } = await import('../pdf/fromDocx');
    try {
      return { bytes: await docxToPdf(bytes, signal), convertedFrom: 'word' };
    } catch (err) {
      if (err instanceof LoadError && err.kind === 'cancelled') throw err;
      throw new LoadError('docx-unreadable', why(err));
    }
  }
  if (isImageKind(kind)) {
    const { imageToPdf } = await import('../pdf/fromImages');
    try {
      const { pdf, pixels } = await imageToPdf(bytes, kind, signal);
      return { bytes: pdf, convertedFrom: 'photo', photo: kind === 'png' ? 'png' : 'jpg', pixels };
    } catch (err) {
      if (err instanceof LoadError && err.kind === 'cancelled') throw err;
      throw new LoadError('image-unreadable', why(err));
    }
  }
  // A PDF, or a file that isn't a picture: the PDF reader decides.
  if (kind !== 'unknown') return { bytes };
  // Office's old container: a .doc, or a .docx locked with a password.
  if ([0xd0, 0xcf, 0x11, 0xe0].every((b, i) => bytes[i] === b)) {
    if (/\.doc$/i.test(file.name)) throw new LoadError('old-word');
    if (/\.docx$/i.test(file.name)) throw new LoadError('locked-word');
  }
  throw new LoadError('not-pdf');
}
