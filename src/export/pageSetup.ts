/**
 * Page setup for putting several photos in one PDF: paper, direction, and how
 * many photos go on a page, as in a print dialog. The same sums place the
 * photos in the preview on screen and in the PDF, so the two always match.
 */
export type Paper = 'a4' | 'letter';
export type PerPage = 1 | 2 | 4;

export interface PageSetup {
  paper: Paper;
  landscape: boolean;
  perPage: PerPage;
}

/** Sizes in points (72 to an inch), upright. */
export const PAPERS: Record<Paper, { name: string; width: number; height: number }> = {
  a4: { name: 'A4', width: 595.28, height: 841.89 },
  letter: { name: 'Letter', width: 612, height: 792 },
};

/** Half an inch, which every printer can manage. */
const MARGIN = 36;
const GAP = 18;

export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function paperSize({ paper, landscape }: PageSetup): { width: number; height: number } {
  const { width, height } = PAPERS[paper];
  return landscape ? { width: height, height: width } : { width, height };
}

/** Where photos can go on a page, in reading order. Two go one above the other on an upright page: front on top, back below. */
export function cellsOf(setup: PageSetup): Place[] {
  const { width, height } = paperSize(setup);
  const columns = setup.perPage === 4 || (setup.perPage === 2 && setup.landscape) ? 2 : 1;
  const rows = setup.perPage / columns;
  const w = (width - MARGIN * 2 - GAP * (columns - 1)) / columns;
  const h = (height - MARGIN * 2 - GAP * (rows - 1)) / rows;
  return Array.from({ length: setup.perPage }, (_, i) => ({
    x: MARGIN + (i % columns) * (w + GAP),
    y: MARGIN + Math.floor(i / columns) * (h + GAP),
    width: w,
    height: h,
  }));
}

/** The largest a photo of this shape (width / height) fits in the space, centred, never cropped or stretched. */
export function fitIn(space: Place, aspect: number): Place {
  const width = Math.min(space.width, space.height * aspect);
  const height = width / aspect;
  return { x: space.x + (space.width - width) / 2, y: space.y + (space.height - height) / 2, width, height };
}

/** Photos in order, split into pages. */
export function intoPages<T>(photos: T[], perPage: PerPage): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < photos.length; i += perPage) pages.push(photos.slice(i, i + perPage));
  return pages;
}

/** Two wide photos are nearly always the front and back of a card, which offices want on one page. */
export function usualSetup(aspects: number[]): PageSetup {
  return { paper: 'a4', landscape: false, perPage: aspects.length === 2 && aspects.every((a) => a > 1.2) ? 2 : 1 };
}
