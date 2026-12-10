import { findMatches } from '../detect/match';

/**
 * The output file's name. File names often carry the very details being
 * redacted ("Asha_PAN_ABCPT1234Q.pdf"), so if the same detection rules find
 * anything in the name, we use a neutral name instead.
 */
export function safeOutputName(original: string): string {
  const base = original.replace(/\.pdf$/i, '');
  const spaced = base.replace(/[_]+/g, ' ');
  if (findMatches(spaced).length > 0 || findMatches(base).length > 0) return 'redacted-document.pdf';
  return `${plain(base) || 'document'}-redacted.pdf`;
}

/** Keeps it a plain, portable file name. */
function plain(name: string): string {
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what we strip
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[-\s.]+|[-\s]+$/g, '').slice(0, 120);
}

/** A name typed by the person: made safe for every system, always ending in .pdf. */
export function tidyFileName(typed: string): string {
  const base = plain(typed.trim().replace(/\.pdf$/i, ''));
  return `${base || 'redacted-document'}.pdf`;
}

/** True if the name seems to contain a detail the rules would flag (a PAN, a phone number…). */
export function nameLooksPrivate(name: string): boolean {
  const base = name.replace(/\.pdf$/i, '');
  return findMatches(base).length > 0 || findMatches(base.replace(/_+/g, ' ')).length > 0;
}

