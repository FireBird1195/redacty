import type { SelectableWord } from '../geometry/textSelect';
import type { Rotation } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';

/**
 * Saved Layouts: "you blacked out these spots in the last file, here they are
 * in this one". It is matching, not a trained model: a layout is a list of
 * spots, each remembered by the fixed words around it ("Employee name").
 *
 * Positions here are in PAGE HEIGHTS, on the page as displayed: x runs from 0
 * to the page's width/height ratio, y from 0 to 1. One unit for both
 * directions keeps "just to the right of" and "just below" comparable.
 */

/** The words on one page, as read from the PDF or by the image reader. */
export interface PageWords {
  /** Displayed width divided by displayed height. */
  aspect: number;
  /** The page's own rotation; words are stored unrotated, like boxes. */
  rotation: Rotation;
  words: SelectableWord[];
}

/** A word that belongs to the form, not to the person: used to recognise the layout. */
export interface Mark {
  t: string;
  /** Left edge and vertical middle. */
  x: number;
  y: number;
  /** How many files it was seen in. */
  n: number;
}

/** A label next to a spot, and where the spot sits from it. */
export interface Anchor {
  t: string;
  side: 'left' | 'above';
  dx: number;
  dy: number;
  n: number;
}

export interface Spot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rows of text it covered; 0 means a picture, a signature or empty paper. */
  lines: number;
  /** Middle of the first covered row, from the top of the spot. */
  row0: number;
  /** Other text (not covered) carried on right below it, so never grow downwards. */
  below: boolean;
  /** Covered several columns at once: keep the whole area, not just the words. */
  block: boolean;
  anchors: Anchor[];
  /** Files in a row where the person didn't want it. Two, and it's dropped. */
  misses: number;
}

export interface LayoutPage {
  aspect: number;
  marks: Mark[];
  spots: Spot[];
}

export interface Layout {
  id: string;
  /** Only saved layouts have a name. */
  name?: string;
  savedAt?: number;
  /** Files it was learned from. */
  files: number;
  /** Kinds of detail (PAN, name…) the person redacted every time they came up. */
  kinds: string[];
  pages: Record<number, LayoutPage>;
}

/** One finished file, as something to learn from. */
export interface Example {
  id: string;
  pages: PageWords[];
  boxes: { page: number; rect: NormalizedRect; group?: string }[];
  /** Suggestions still waiting for a decision: leaving them is not a "no". */
  open?: { page: number; rect: NormalizedRect }[];
  /** Everything automatic checks found, redacted or not: never kept as a label. */
  found: { page: number; category: string; rects: NormalizedRect[]; redacted: boolean }[];
}

/** One spot, found again in another file. */
export interface Placed {
  spotId: string;
  page: number;
  rects: NormalizedRect[];
  /** What is there now. Kept in memory only, to show the person. */
  text: string;
  /** True when its label (or the fixed words around it) was found where expected. */
  sure: boolean;
}

export interface Match {
  layout: Layout;
  /** 0 to 1: how many of the layout's fixed words are in the right place. */
  score: number;
  placed: Placed[];
}
