import type { PageIndex, Rotation } from './pdf';

export type ExportQuality = 'smallest' | 'standard' | 'high' | 'print';

/** Dots per inch for each setting. PDF pages are measured at 72 points per inch. */
export const QUALITY_DPI: Record<ExportQuality, number> = { smallest: 100, standard: 150, high: 220, print: 300 };
/** JPEG quality (0..1). Higher keeps text crisper at the cost of size. */
export const QUALITY_JPEG: Record<ExportQuality, number> = { smallest: 0.75, standard: 0.85, high: 0.9, print: 0.92 };

/** A photo that stays a photo: as big as it was, or at most this many pixels on its longer side. */
export type PhotoSize = 'full' | 'medium' | 'small';
export const PHOTO_LONGEST: Record<PhotoSize, number> = { full: Infinity, medium: 2048, small: 1024 };

/** What comes back. Photos can come back as photos; everything else is a PDF. */
export type OutputFormat = 'pdf' | 'jpg' | 'png';
export const FORMATS: Record<OutputFormat, { name: string; mime: string }> = {
  pdf: { name: 'PDF', mime: 'application/pdf' },
  jpg: { name: 'JPG', mime: 'image/jpeg' },
  png: { name: 'PNG', mime: 'image/png' },
};

export interface ExportPage {
  index: PageIndex;
  /** Rotation to bake into the image (PDF's own plus any the user added). */
  rotation: Rotation;
}

export interface ExportProgress {
  phase: 'rendering' | 'building' | 'verifying';
  done: number;
  total: number;
}

export interface VerificationCheck {
  id: 'opens' | 'page-count' | 'no-text' | 'no-metadata' | 'no-active-content' | 'page-sizes' | 'boxes' | 'password';
  label: string;
  passed: boolean;
  detail?: string;
}

export interface VerificationResult {
  passed: boolean;
  checks: VerificationCheck[];
}

export interface ExportResult {
  bytes: Uint8Array;
  format: OutputFormat;
  fileName: string;
  pageCount: number;
  /** Lowest resolution actually used, and the one asked for. Very large pages are made smaller, so the browser can hold them. */
  minDpi: number;
  askedDpi?: number;
  /** A photo too big for this browser to hold, saved smaller: its new size in pixels. */
  shrunkTo?: { width: number; height: number };
  /** Laid out on a paper size: which ("A4"). */
  paper?: string;
  /** The password it was locked with. Only in memory, to show the finished file. */
  password?: string;
  verification: VerificationResult;
}
