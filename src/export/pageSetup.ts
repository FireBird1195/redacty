/**
 * Page setup for a finished PDF: paper size, direction, and how many pages or
 * photos go on each sheet, as in a print dialog. The same sums place things
 * in the preview on screen and in the PDF, so the two always match.
 */
export type Paper = 'same' | 'a4' | 'letter';
/** Automatic turns each sheet whichever way fits what's on it best. */
export type Direction = 'auto' | 'portrait' | 'landscape';
export type PerPage = 1 | 2 | 4;

export interface PageSetup {
  paper: Paper;
  direction: Direction;
  perPage: PerPage;
}

export interface Size {
  width: number;
  height: number;
}

/** What goes on a sheet: a page or a photo, the way up it will be. */
export interface Shape extends Size {
  photo: boolean;
}

export interface Place extends Size {
  x: number;
  y: number;
}

/** One sheet of the finished PDF, and where each thing on it goes. */
export interface Sheet extends Size {
  places: Place[];
}

/** Every page keeps its own size and shape. */
export const AS_IT_IS: PageSetup = { paper: 'same', direction: 'auto', perPage: 1 };

/** Sizes in points (72 to an inch), upright. */
export const PAPERS: Record<Exclude<Paper, 'same'>, Size & { name: string }> = {
  a4: { name: 'A4', width: 595.28, height: 841.89 },
  letter: { name: 'US Letter', width: 612, height: 792 },
};

/** Half an inch, which every printer can manage. */
const MARGIN = 36;
const GAP = 18;

/** Where things can go on a sheet, in reading order. Two go one above the other on an upright sheet: front on top, back below. */
export function cellsOf(sheet: Size, perPage: PerPage, margin = MARGIN): Place[] {
  const columns = perPage === 4 || (perPage === 2 && sheet.width > sheet.height) ? 2 : 1;
  const rows = perPage / columns;
  const width = (sheet.width - margin * 2 - GAP * (columns - 1)) / columns;
  const height = (sheet.height - margin * 2 - GAP * (rows - 1)) / rows;
  return Array.from({ length: perPage }, (_, i) => ({
    x: margin + (i % columns) * (width + GAP),
    y: margin + Math.floor(i / columns) * (height + GAP),
    width,
    height,
  }));
}

/** The largest a thing of this shape (width / height) fits in the space, centred, never cropped or stretched. */
export function fitIn(space: Place, aspect: number): Place {
  const width = Math.min(space.width, space.height * aspect);
  const height = width / aspect;
  return { x: space.x + (space.width - width) / 2, y: space.y + (space.height - height) / 2, width, height };
}

/** Things in order, split into sheets. */
export function intoPages<T>(things: T[], perPage: PerPage): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < things.length; i += perPage) pages.push(things.slice(i, i + perPage));
  return pages;
}

/** Lays everything out, sheet by sheet. */
export function layOut(shapes: Shape[], setup: PageSetup): Sheet[] {
  if (setup.paper === 'same') return shapes.map(({ width, height }) => ({ width, height, places: [{ x: 0, y: 0, width, height }] }));
  const { width, height } = PAPERS[setup.paper];
  return intoPages(shapes, setup.perPage).map((group) => {
    // A document's page has its own margins already; a photo has none.
    const margin = setup.perPage === 1 && !group[0].photo ? 0 : MARGIN;
    const on = (size: Size): Sheet => {
      const cells = cellsOf(size, setup.perPage, margin);
      return { ...size, places: group.map((s, i) => fitIn(cells[i], s.width / s.height)) };
    };
    const upright = on({ width, height });
    if (setup.direction === 'portrait') return upright;
    const wide = on({ width: height, height: width });
    if (setup.direction === 'landscape') return wide;
    const used = (s: Sheet) => s.places.reduce((n, p) => n + p.width * p.height, 0);
    return used(wide) > used(upright) * 1.01 ? wide : upright;
  });
}

/**
 * Photos have no paper of their own, so they start on A4. Two wide ones are
 * nearly always the front and back of a card, which offices want on one page.
 */
export function usualSetup(shapes: Shape[]): PageSetup {
  if (shapes.length === 0 || shapes.some((s) => !s.photo)) return AS_IT_IS;
  return { paper: 'a4', direction: 'auto', perPage: shapes.length === 2 && shapes.every((s) => s.width > s.height * 1.2) ? 2 : 1 };
}
