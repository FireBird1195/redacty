/**
 * What a picture file holds besides the picture.
 *
 * JPG and PNG files are a list of labelled parts. Only a few of them are the
 * picture; the rest can carry a location, a camera name, a thumbnail of the
 * unredacted photo, or anything a program cared to add. The new photo is drawn
 * from scratch, so none of the original's parts are in it, but some browsers
 * add a few of their own. We keep the parts that make the picture and drop
 * everything else, then list the parts again to prove it.
 */
export type PictureFormat = 'jpg' | 'png';

interface Part {
  name: string;
  start: number;
  end: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_PICTURE = new Set(['signature', 'IHDR', 'PLTE', 'tRNS', 'sRGB', 'IDAT', 'IEND']);

/** Every part of the file, in order. Bytes after the picture's end are a part called "after the end". */
export function partsOf(bytes: Uint8Array, format: PictureFormat): Part[] {
  const parts = format === 'jpg' ? jpegParts(bytes) : pngParts(bytes);
  const end = parts[parts.length - 1].end;
  if (end < bytes.length) parts.push({ name: 'after the end', start: end, end: bytes.length });
  return parts;
}

function jpegParts(b: Uint8Array): Part[] {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('Not a JPG');
  const parts: Part[] = [{ name: 'start', start: 0, end: 2 }];
  let at = 2;
  while (at + 1 < b.length) {
    if (b[at] !== 0xff) throw new Error('Damaged JPG');
    const marker = b[at + 1];
    if (marker === 0xff) {
      at++; // padding is allowed before a marker, and is not kept
      continue;
    }
    if (marker === 0xd9) {
      parts.push({ name: 'end', start: at, end: at + 2 });
      return parts;
    }
    const length = (b[at + 2] << 8) | b[at + 3];
    let end = at + 2 + length;
    if (!(length >= 2) || end > b.length) throw new Error('Damaged JPG');
    // A scan's compressed pixels follow its header, up to the next marker
    // (FF00 is an escaped FF, FFD0 to FFD7 are restart points inside the scan).
    if (marker === 0xda) {
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;
    }
    parts.push({ name: jpegName(b, at, marker, length), start: at, end });
    at = end;
  }
  throw new Error('Damaged JPG');
}

function jpegName(b: Uint8Array, at: number, marker: number, length: number): string {
  // The plain JFIF header: 16 bytes, which leaves no room for a thumbnail.
  if (marker === 0xe0 && length === 16 && String.fromCharCode(...b.subarray(at + 4, at + 8)) === 'JFIF') return 'JFIF';
  if (marker >= 0xe0 && marker <= 0xef) return `APP${marker - 0xe0}`;
  if (marker === 0xfe) return 'comment';
  // Tables, frame header, restart interval and scans: the picture itself.
  if ([0xdb, 0xc4, 0xdd, 0xda].includes(marker) || (marker >= 0xc0 && marker <= 0xc2)) return 'picture';
  return `marker ${marker.toString(16)}`;
}

function pngParts(b: Uint8Array): Part[] {
  if (!PNG_SIGNATURE.every((v, i) => b[i] === v)) throw new Error('Not a PNG');
  const parts: Part[] = [{ name: 'signature', start: 0, end: 8 }];
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 8; at + 12 <= b.length; ) {
    const end = at + 12 + view.getUint32(at);
    if (end > b.length) break;
    const name = String.fromCharCode(...b.subarray(at + 4, at + 8));
    parts.push({ name, start: at, end });
    if (name === 'IEND') return parts;
    at = end;
  }
  throw new Error('Damaged PNG');
}

const isPicture = (name: string, format: PictureFormat) => (format === 'jpg' ? ['start', 'JFIF', 'picture', 'end'].includes(name) : PNG_PICTURE.has(name));

/** Names of the parts that aren't the picture. Empty for a clean file. */
export const extraParts = (bytes: Uint8Array, format: PictureFormat): string[] =>
  partsOf(bytes, format).flatMap((p) => (isPicture(p.name, format) ? [] : [p.name]));

/** The same picture with every other part left out. The pixels aren't touched. */
export function onlyPicture(bytes: Uint8Array, format: PictureFormat): Uint8Array {
  const keep = partsOf(bytes, format).filter((p) => isPicture(p.name, format));
  const out = new Uint8Array(keep.reduce((n, p) => n + p.end - p.start, 0));
  let at = 0;
  for (const p of keep) {
    out.set(bytes.subarray(p.start, p.end), at);
    at += p.end - p.start;
  }
  return out;
}
