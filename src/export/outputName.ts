import { findMatches } from '../detect/match';

/**
 * The redacted file's name. The original's name is not reused: names often
 * carry the very details being hidden ("Asha_Mehta_PAN_ABCPT1234Q.pdf"), and
 * a plain personal name can't be spotted by pattern rules. People can rename
 * it in the export dialog, which warns if the new name looks private.
 */
export const DEFAULT_OUTPUT_NAME = 'redacted-document.pdf';

/** Kept for callers that pass the original name; it is deliberately ignored. */
export function safeOutputName(_original?: string): string {
  return DEFAULT_OUTPUT_NAME;
}

/** Keeps it a plain, portable file name. */
function plain(name: string): string {
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what we strip
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[-\s.]+|[-\s]+$/g, '').slice(0, 120);
}

/** A name typed by the person: made safe for every system, always ending in .pdf. */
export function tidyFileName(typed: string): string {
  const base = plain(typed.trim().replace(/\.pdf$/i, ''));
  return base ? `${base}.pdf` : DEFAULT_OUTPUT_NAME;
}

/**
 * True if the name seems to contain a detail the rules would flag (a PAN, a
 * phone number…). File names join words with _ and -, and many rules refuse a
 * number that touches a hyphen, so the name is also checked with both turned
 * into spaces.
 */
export function nameLooksPrivate(name: string): boolean {
  const base = name.replace(/\.pdf$/i, '');
  return [base, base.replace(/_+/g, ' '), base.replace(/[_-]+/g, ' ')].some((v) => findMatches(v).length > 0);
}
