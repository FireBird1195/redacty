import type { PageIndex } from './pdf';

/**
 * A rectangle in NORMALISED, UNROTATED page space. This is the single source
 * of truth for every redaction.
 *
 * - Normalised: values are fractions 0..1 of the page's width and height, so
 *   the same numbers work at any zoom, on any screen, and at any export DPI.
 * - Unrotated: measured on the page as stored in the PDF, before its /Rotate
 *   is applied. Rotation is purely a display concern, handled at the edges.
 * - Origin is the top-left corner; x grows right, y grows down.
 */
export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RedactionRect {
  id: string;
  page: PageIndex;
  rect: NormalizedRect;
  source: 'manual' | 'detection';
  /** Links a box to the detection that created it (Phase 4). */
  detectionId?: string;
}
