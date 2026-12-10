import type { PageIndex, Rotation } from './pdf';

export type ExportQuality = 'balanced' | 'high';

/** Dots per inch for each setting. PDF pages are measured at 72 points per inch. */
export const QUALITY_DPI: Record<ExportQuality, number> = { balanced: 150, high: 300 };
/** JPEG quality (0..1). Higher keeps text crisper at the cost of size. */
export const QUALITY_JPEG: Record<ExportQuality, number> = { balanced: 0.85, high: 0.92 };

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
  id: 'opens' | 'page-count' | 'no-text' | 'no-metadata' | 'no-active-content' | 'page-sizes';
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
  fileName: string;
  pageCount: number;
  /** Lowest resolution actually used (may be reduced on low-memory devices). */
  minDpi: number;
  verification: VerificationResult;
}
