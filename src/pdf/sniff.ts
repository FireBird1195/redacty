import { hasPdfHeader } from './validate';

/** What a file really is, from its first bytes (the name can lie). */
export type FileKind = 'pdf' | 'jpeg' | 'png' | 'webp' | 'heic' | 'docx' | 'unknown';

export function sniffKind(bytes: Uint8Array, fileName = ''): FileKind {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp') {
    const brand = ascii(b, 8, 4);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'heic';
  }
  if (hasPdfHeader(b)) return 'pdf';
  // A .docx is a zip file ("PK") whose name ends in .docx.
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && /\.docx$/i.test(fileName)) return 'docx';
  return 'unknown';
}

export const isImageKind = (k: FileKind) => k === 'jpeg' || k === 'png' || k === 'webp' || k === 'heic';

function ascii(b: Uint8Array, start: number, len: number) {
  return String.fromCharCode(...b.subarray(start, start + len));
}

/** "IMG_2041.HEIC" -> "IMG_2041.pdf" */
export function pdfNameFor(fileName: string): string {
  return fileName.replace(/\.[^./\\]+$/, '') + '.pdf';
}
