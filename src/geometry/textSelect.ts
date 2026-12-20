/**
 * Redact by selecting text: press on a word in Select mode, drag to another
 * word, and every word in between (in reading order) is redacted, one box per
 * line. This is the maths behind it, kept pure so it can be unit tested.
 *
 * Mental model: like selecting text in a word processor, except the unit is a
 * whole word. A redaction must never leave half a letter showing, so we
 * never cut inside a word; each word's box gets the same safety margin as an
 * automatic suggestion (see detect/match.ts).
 *
 * All rects here are in the STORED space (normalised, unrotated). The caller
 * turns pointer positions into that space and turns the result back for display.
 */
import { conservativeCharSpan } from '../detect/charWidths';
import type { TextRun } from '../pdf/text';
import type { NormalizedRect } from '../types/redaction';
import { clampRect, pdfRectToNormalized, type Point } from './coords';

/** Same safety margins as detected values, in multiples of the font size. */
const PAD_X = 0.3;
const PAD_Y = 0.1;

export interface SelectableWord {
  text: string;
  rect: NormalizedRect;
  /** Words with the same line number sit on one printed line. */
  line: number;
}

/** Same line if their vertical centres are close relative to font size (as in detect/normalize.ts). */
function sameLine(a: TextRun, b: TextRun): boolean {
  const ca = (a.box.top + a.box.bottom) / 2;
  const cb = (b.box.top + b.box.bottom) / 2;
  return Math.abs(ca - cb) < 0.5 * Math.max(a.size, b.size);
}

/**
 * Splits the page's text pieces into words with a box each, in the order the
 * PDF draws them (for almost every document, that is reading order).
 */
export function pageWords(runs: TextRun[], view: [number, number, number, number]): SelectableWord[] {
  const words: SelectableWord[] = [];
  let line = 0;
  let prev: TextRun | undefined;
  // A line can end on a blank piece; the next word still starts a new line.
  let lineEnded = false;
  for (const run of runs) {
    if (!run.str.trim()) {
      lineEnded ||= run.hasEOL;
      continue;
    }
    if (prev && (lineEnded || prev.hasEOL || !sameLine(prev, run))) line++;
    prev = run;
    lineEnded = false;
    const w = run.box.right - run.box.left;
    const h = run.box.top - run.box.bottom;
    // Text set at an angle: its box is not a strip along x, so we can't place
    // letters inside it. The whole piece is one word.
    const sideways = h > 2 * run.size;
    const pad = (left: number, right: number) =>
      clampRect(
        pdfRectToNormalized(
          { left: left - PAD_X * run.size, right: right + PAD_X * run.size, bottom: run.box.bottom - PAD_Y * run.size, top: run.box.top + PAD_Y * run.size },
          view,
        ),
      );
    if (sideways || run.isWord) {
      words.push({ text: run.str.trim(), rect: pad(run.box.left, run.box.right), line });
      continue;
    }
    for (const m of run.str.matchAll(/\S+/g)) {
      const from = m.index;
      const span = conservativeCharSpan(run.str, from, from + m[0].length - 1);
      words.push({ text: m[0], rect: pad(run.box.left + w * span.from, run.box.left + w * span.to), line });
    }
  }
  return words;
}

const contains = (r: NormalizedRect, p: Point) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

function distance(r: NormalizedRect, p: Point): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.width));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.height));
  return Math.hypot(dx, dy);
}

/**
 * The word under a point, for starting a selection. A press counts if it's on
 * a word or in the small gap between words on a line, so a press between two
 * words still starts on text. Returns null for empty paper.
 */
export function wordAt(words: SelectableWord[], p: Point): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (let i = 0; i < words.length; i++) {
    const r = words[i].rect;
    if (contains(r, p)) return i;
    // Only words on the line under the pointer, and only nearby ones.
    if (p.y < r.y || p.y > r.y + r.height) continue;
    const d = distance(r, p);
    if (d < bestD && d < r.height) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

/**
 * The word a drag has reached. Unlike wordAt this always answers (when the page
 * has text): past the end of a line it's the last word on that line, and in
 * the gap between lines it's the nearest word.
 */
export function nearestWord(words: SelectableWord[], p: Point): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  let bestOnLine: number | null = null;
  let bestLineD = Infinity;
  for (let i = 0; i < words.length; i++) {
    const r = words[i].rect;
    const d = distance(r, p);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
    if (p.y >= r.y && p.y <= r.y + r.height && d < bestLineD) {
      bestOnLine = i;
      bestLineD = d;
    }
  }
  return bestOnLine ?? best;
}

/**
 * Boxes for the words from `a` to `b` (either order), one box per run of
 * neighbouring words on a line. A selection across two columns gives separate
 * boxes per column, because the words in between aren't neighbours in reading order.
 */
export function selectionRects(words: SelectableWord[], a: number, b: number): NormalizedRect[] {
  const from = Math.max(0, Math.min(a, b));
  const to = Math.min(words.length - 1, Math.max(a, b));
  const out: NormalizedRect[] = [];
  let line = -1;
  for (let i = from; i <= to; i++) {
    const { rect: r, line: l } = words[i];
    const last = out[out.length - 1];
    // A new box on a new line, or where the next word sits left of the last
    // one (text drawn out of order) or far to its right (another column).
    const joins = last && l === line && r.x >= last.x && r.x - (last.x + last.width) < 3 * r.height;
    if (joins) {
      const x2 = Math.max(last.x + last.width, r.x + r.width);
      const y1 = Math.min(last.y, r.y);
      const y2 = Math.max(last.y + last.height, r.y + r.height);
      out[out.length - 1] = { x: last.x, y: y1, width: x2 - last.x, height: y2 - y1 };
    } else out.push({ ...r });
    line = l;
  }
  return out;
}
