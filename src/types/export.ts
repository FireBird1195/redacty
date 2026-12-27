import type { PageIndex, Rotation } from './pdf';

export type ExportQuality = 'balanced' | 'high';

/** Dots per inch for each setting. PDF pages are measured at 72 points per inch. */
export const QUALITY_DPI: Record<ExportQuality, number> = { balanced: 150, high: 300 };
/** JPEG quality (0..1). Higher keeps text crisper at the cost of size. */
export const QUALITY_JPEG: Record<ExportQuality, number> = { balanced: 0.85, high: 0.92 };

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
  id: 'opens' | 'page-count' | 'no-text' | 'no-metadata' | 'no-active-content' | 'page-sizes' | 'boxes';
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
  verification: VerificationResult;
}
