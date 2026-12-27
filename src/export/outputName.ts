import { findMatches } from '../detect/match';
import type { OutputFormat } from '../types/export';

/**
 * The redacted file's name. The original's name is not reused: names often
 * carry the very details being hidden ("Asha_Mehta_PAN_ABCPT1234Q.pdf"), and
 * a plain personal name can't be spotted by pattern rules. People can rename
 * it in the export dialog, which warns if the new name looks private.
 */
export const DEFAULT_OUTPUT_NAME = 'redacted-document.pdf';

const DEFAULT_PHOTO_NAME = 'redacted-photo';
const ENDING = /\.(pdf|jpe?g|png)$/i;

/** Kept for callers that pass the original name; it is deliberately ignored. */
export function safeOutputName(_original?: string): string {
  return DEFAULT_OUTPUT_NAME;
}

/** Keeps it a plain, portable file name. */
function plain(name: string): string {
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what we strip
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[-\s.]+|[-\s]+$/g, '').slice(0, 120);
}

/** A name typed by the person: made safe for every system, always with the ending that matches the file. */
export function tidyFileName(typed: string, format: OutputFormat = 'pdf'): string {
  const base = plain(typed.trim().replace(ENDING, ''));
  if (base) return `${base}.${format}`;
  return format === 'pdf' ? DEFAULT_OUTPUT_NAME : `${DEFAULT_PHOTO_NAME}.${format}`;
}

/** What one file comes back as. Photos stay photos unless the person wants PDFs. */
export const formatOf = (f: { photo?: 'jpg' | 'png' }, photosAsPdf = false): OutputFormat => (photosAsPdf ? 'pdf' : (f.photo ?? 'pdf'));

/**
 * True if the name seems to contain a detail the rules would flag (a PAN, a
 * phone number…). File names join words with _ and -, and many rules refuse a
 * number that touches a hyphen, so the name is also checked with both turned
 * into spaces.
 */
export function nameLooksPrivate(name: string): boolean {
  const base = name.replace(ENDING, '');
  return [base, base.replace(/_+/g, ' '), base.replace(/[_-]+/g, ' ')].some((v) => findMatches(v).length > 0);
}

/**
 * Names for a whole set: "redacted-01.pdf", in the order on screen. With
 * `keep`, the originals' names, for people who need to match them up (the
 * dialog warns that names can be private). Two files never get the same name.
 */
export function outputNames(files: { number: number; name: string; photo?: 'jpg' | 'png' }[], keep = false, photosAsPdf = false): string[] {
  const digits = Math.max(2, String(Math.max(0, ...files.map((f) => f.number))).length);
  const used = new Set<string>();
  return files.map((f) => {
    const base = keep ? tidyFileName(f.name.replace(/\.[^./\\]+$/, '')).replace(/\.pdf$/, '') : '';
    const first = keep ? `${base}-redacted` : `redacted-${String(f.number).padStart(digits, '0')}`;
    const end = formatOf(f, photosAsPdf);
    let name = `${first}.${end}`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${first}-${n}.${end}`;
    used.add(name.toLowerCase());
    return name;
  });
}
