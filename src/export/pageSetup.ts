/**
 * Page setup for a finished PDF: paper size, direction, and how many pages or
 * photos go on each sheet, as in a print dialog. The same sums place things
 * in the preview on screen and in the PDF, so the two always match.
 */
export type Paper = 'same' | 'a4' | 'letter' | 'legal' | 'a5' | 'a6' | 'photo' | 'a3' | 'tabloid' | 'custom';
/** Automatic turns each sheet whichever way fits what's on it best. */
export type Direction = 'auto' | 'portrait' | 'landscape';
export type PerPage = 1 | 2 | 4 | 6 | 9;
export type Margins = 'none' | 'narrow' | 'normal';
/** Fit makes each thing as big as its space. Actual keeps a document's page its own size, made smaller only if it wouldn't fit. */
export type Scale = 'fit' | 'actual';
export type Unit = 'mm' | 'in';

export interface PageSetup {
  paper: Paper;
  direction: Direction;
  perPage: PerPage;
  margins: Margins;
  scale: Scale;
  /** For the custom paper, in points, and the unit it was typed in. It is used exactly as typed, never turned. */
  custom: Size & { unit: Unit };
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

const A4: Size = { width: 595.28, height: 841.89 };

/** Every page keeps its own size and shape. */
export const AS_IT_IS: PageSetup = { paper: 'same', direction: 'auto', perPage: 1, margins: 'none', scale: 'fit', custom: { ...A4, unit: 'mm' } };

/** Sizes in points (72 to an inch), upright; and as people know them. */
export const PAPERS: Record<Exclude<Paper, 'same' | 'custom'>, Size & { name: string; mm: [number, number]; in: [number, number] }> = {
  a4: { name: 'A4', ...A4, mm: [210, 297], in: [8.27, 11.69] },
  letter: { name: 'US Letter', width: 612, height: 792, mm: [216, 279], in: [8.5, 11] },
  legal: { name: 'US Legal', width: 612, height: 1008, mm: [216, 356], in: [8.5, 14] },
  a5: { name: 'A5', width: 419.53, height: 595.28, mm: [148, 210], in: [5.83, 8.27] },
  a6: { name: 'A6', width: 297.64, height: 419.53, mm: [105, 148], in: [4.13, 5.83] },
  photo: { name: 'Photo 4 × 6', width: 288, height: 432, mm: [102, 152], in: [4, 6] },
  a3: { name: 'A3', width: 841.89, height: 1190.55, mm: [297, 420], in: [11.69, 16.54] },
  tabloid: { name: 'Tabloid', width: 792, height: 1224, mm: [279, 432], in: [11, 17] },
};

const POINTS: Record<Unit, number> = { mm: 72 / 25.4, in: 72 };
export const toPoints = (n: number, unit: Unit) => n * POINTS[unit];
/** Whole millimetres, or hundredths of an inch. */
export const fromPoints = (points: number, unit: Unit) => (unit === 'mm' ? Math.round(points / POINTS.mm) : Math.round((points / POINTS.in) * 100) / 100);

/** The smallest and largest custom side: a small label, and a large poster. */
export const CUSTOM_LIMITS: Record<Unit, [number, number]> = { mm: [25, 1200], in: [1, 47] };

/** "210 × 297 mm" */
export function dimensions(paper: Exclude<Paper, 'same'>, custom: Size, unit: Unit): string {
  const [w, h] = paper === 'custom' ? [fromPoints(custom.width, unit), fromPoints(custom.height, unit)] : PAPERS[paper][unit];
  return `${w} × ${h} ${unit}`;
}

const sheetSize = (setup: PageSetup): Size => (setup.paper === 'custom' || setup.paper === 'same' ? setup.custom : PAPERS[setup.paper]);

/** Half an inch is plenty for any printer; a quarter is enough for most. */
const MARGINS: Record<Margins, number> = { none: 0, narrow: 18, normal: 36 };
const GAP = 18;

/** Things across on an upright sheet. A sheet on its side has the same number down instead. */
const ACROSS: Record<PerPage, number> = { 1: 1, 2: 1, 4: 2, 6: 2, 9: 3 };

/** Where things can go on a sheet, in reading order. Two go one above the other on an upright sheet: front on top, back below. */
export function cellsOf(sheet: Size, perPage: PerPage, margin = MARGINS.normal): Place[] {
  const few = ACROSS[perPage];
  const columns = sheet.width > sheet.height ? perPage / few : few;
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
  const { width, height } = sheetSize(setup);
  // Never so wide that a small sheet has no room left.
  const margin = Math.min(MARGINS[setup.margins], width / 8, height / 8);
  return intoPages(shapes, setup.perPage).map((group) => {
    const on = (size: Size): Sheet => {
      const cells = cellsOf(size, setup.perPage, margin);
      return { ...size, places: group.map((s, i) => placeIn(cells[i], s, setup.scale)) };
    };
    const upright = on({ width, height });
    if (setup.paper === 'custom' || setup.direction === 'portrait') return upright;
    const wide = on({ width: height, height: width });
    if (setup.direction === 'landscape') return wide;
    const used = (s: Sheet) => s.places.reduce((n, p) => n + p.width * p.height, 0);
    return used(wide) > used(upright) * 1.01 ? wide : upright;
  });
}

/** A photo has no size of its own on paper, only pixels, so it always fits its space. */
function placeIn(space: Place, shape: Shape, scale: Scale): Place {
  const fit = fitIn(space, shape.width / shape.height);
  if (scale === 'fit' || shape.photo || fit.width <= shape.width) return fit;
  return { x: space.x + (space.width - shape.width) / 2, y: space.y + (space.height - shape.height) / 2, width: shape.width, height: shape.height };
}

/**
 * The setup, with a sensible answer for whatever hasn't been chosen. Photos
 * have no paper of their own, so they start on A4; two wide ones are nearly
 * always the front and back of a card, which offices want on one page. A
 * document's page has margins of its own already.
 */
export function settle(shapes: Shape[], chosen: Partial<PageSetup>, joined = true): PageSetup {
  const photos = joined && shapes.length > 0 && shapes.every((s) => s.photo);
  const setup: PageSetup = photos
    ? { ...AS_IT_IS, paper: 'a4', perPage: shapes.length === 2 && shapes.every((s) => s.width > s.height * 1.2) ? 2 : 1, ...chosen }
    : { ...AS_IT_IS, ...chosen };
  return { ...setup, margins: chosen.margins ?? (photos || setup.perPage > 1 ? 'normal' : 'none') };
}

/** Which pages "1-3, 5" means, from 0, in order. Null if it can't be read or a page doesn't exist. */
export function pagesIn(text: string, pageCount: number): number[] | null {
  const picked = new Set<number>();
  for (const part of text.split(/[,;]/).map((p) => p.trim())) {
    if (!part) continue;
    const m = /^(\d+)(?:\s*(?:-|–|to)\s*(\d+))?$/.exec(part);
    if (!m) return null;
    const [from, to] = [Number(m[1]), Number(m[2] ?? m[1])];
    if (from < 1 || to < from || to > pageCount) return null;
    for (let n = from; n <= to; n++) picked.add(n - 1);
  }
  return picked.size ? [...picked].sort((a, b) => a - b) : null;
}
