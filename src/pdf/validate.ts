import { MAX_FILE_BYTES } from '../lib/limits';
import { LoadError } from '../types/pdf';

/**
 * The PDF specification says a file starts with "%PDF-". In practice some
 * generators put a few junk bytes first, and readers accept the header anywhere
 * in the first 1024 bytes. We do the same: strict enough to reject a renamed
 * .docx or .jpg, lenient enough not to reject real PDFs.
 */
const HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
const HEADER_SEARCH_WINDOW = 1024;

export function hasPdfHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, HEADER_SEARCH_WINDOW) - HEADER.length;
  for (let i = 0; i <= limit; i++) {
    let match = true;
    for (let j = 0; j < HEADER.length; j++) {
      if (bytes[i + j] !== HEADER[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

/** Cheap checks that run before we hand anything to the PDF parser. */
export function validatePdfBytes(bytes: Uint8Array, maxBytes = MAX_FILE_BYTES): void {
  if (bytes.length === 0) throw new LoadError('empty-file');
  if (bytes.length > maxBytes) throw new LoadError('too-large');
  if (!hasPdfHeader(bytes)) throw new LoadError('not-pdf');
}

/** Check size from file metadata first, so we never read a 2 GB file into memory. */
export function validateFileSize(size: number, maxBytes = MAX_FILE_BYTES): void {
  if (size === 0) throw new LoadError('empty-file');
  if (size > maxBytes) throw new LoadError('too-large');
}
