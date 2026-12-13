import type { DetectionCandidate, PageTextStatus } from '../types/detection';
import type { NormalizedRect } from '../types/redaction';

/** Images bigger than this share of the page are backgrounds or full-page scans, not a photo to box. */
const MAX_IMAGE_SHARE = 0.85;

function area(r: NormalizedRect): number {
  return r.width * r.height;
}

function overlap(a: NormalizedRect, b: NormalizedRect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Photos, signatures, stamps and scanned cards on text pages often hold
 * personal details, so each one becomes a one-tap suggestion. An image that is
 * mostly a QR code or barcode already found is skipped, so the same thing is
 * not suggested twice, and so is a background with the page's text over it.
 */
export function imageCandidates(
  pageText: PageTextStatus[],
  imageRegions: NormalizedRect[][],
  barcodes: DetectionCandidate[],
  textOverImage: boolean[][] = [],
): DetectionCandidate[] {
  const out: DetectionCandidate[] = [];
  imageRegions.forEach((regions, page) => {
    if (pageText[page] !== 'has-text') return;
    regions.forEach((r, k) => {
      if (area(r) > MAX_IMAGE_SHARE) return;
      // Text is written over it: a coloured panel or letterhead behind the page's text, not a photo.
      if (textOverImage[page]?.[k]) return;
      const isBarcode = barcodes.some((b) => b.page === page && b.rects.some((br) => overlap(r, br) > 0.5 * area(r)));
      if (isBarcode) return;
      out.push({
        id: `image-${page}-${k}`,
        page,
        category: 'image',
        matchedText: `Image, ${Math.round(r.width * 100)}% × ${Math.round(r.height * 100)}% of the page`,
        rects: [r],
        validation: 'format-only',
      });
    });
  });
  return out;
}

/**
 * The images on a text page that the image reader reads by itself. A panel
 * or letterhead with the page's text written over it is left out (its text
 * is already read from the page), unless it covers nearly the whole page,
 * like a scanned form that was typed onto.
 */
export function imagesToRead(imageRegions: NormalizedRect[][], textOverImage: boolean[][] | undefined, page: number): NormalizedRect[] {
  const over = textOverImage?.[page] ?? [];
  return (imageRegions[page] ?? []).filter((r, k) => !over[k] || area(r) > MAX_IMAGE_SHARE);
}
