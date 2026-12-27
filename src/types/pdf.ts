/**
 * Core data models for a loaded PDF.
 *
 * These are plain data (no PDF.js objects), so they are easy to test, log
 * safely and store in React state. The live PDF.js document handle is kept
 * separately (see pdf/load.ts) because it holds memory that must be released.
 */

export type PageIndex = number; // 0-based

/** PDF page rotation is always a multiple of 90 degrees. */
export type Rotation = 0 | 90 | 180 | 270;

export interface PageInfo {
  index: PageIndex;
  /** Unrotated page width in PDF points (1 point = 1/72 inch). */
  widthPt: number;
  /** Unrotated page height in PDF points. */
  heightPt: number;
  /** The page's /Rotate value, normalised to 0/90/180/270. */
  rotation: Rotation;
}

export interface LoadedDocument {
  /** Random per-session id. Never derived from the file's contents. */
  id: string;
  /** SHA-256 of the file's bytes, for "Remember my boxes" only. Stays on this device. */
  fingerprint?: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  pages: PageInfo[];
}

/** Every way loading can fail, each mapped to a clear user-facing message. */
export type LoadErrorKind =
  | 'empty-file'
  | 'too-large'
  | 'not-pdf'
  | 'image-unreadable'
  | 'docx-unreadable'
  | 'old-word'
  | 'locked-word'
  | 'too-many-pages'
  | 'password-required'
  | 'password-incorrect'
  | 'corrupt'
  | 'cancelled'
  | 'unknown';

export class LoadError extends Error {
  readonly kind: LoadErrorKind;
  constructor(kind: LoadErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'LoadError';
    this.kind = kind;
  }
}
