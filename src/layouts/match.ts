/**
 * Finds a layout's spots in another file. Pure, so it can be tested on
 * made-up documents (tests/unit/layoutScorecard.test.ts).
 *
 * 1. Recognise: how many of the layout's fixed words are about where they were?
 * 2. Place: find each spot's label again and measure from it, so a longer
 *    address higher up can push everything down without moving a box off target.
 * 3. Fit: take the words that are there now, so a longer name is covered to its end.
 */
import type { Area, Rows, W } from './words';
import { bounds, covers, fromArea, gapBetween, median, midY, right, sameWord, toRows } from './words';
import type { Anchor, Layout, LayoutPage, Match, PageWords, Placed, Spot } from './types';

/** Below this share of familiar words, the file is a different document. */
export const SAME_LAYOUT = 0.55;
/** Fewer fixed words than this say too little to recognise anything. */
export const FEWEST_MARKS = 4;
/** How far a fixed word may have moved (page heights). */
const DRIFT_X = 0.04;
const DRIFT_Y = 0.14;
/** Two in a row, and a spot is no longer suggested. */
export const MAX_MISSES = 2;

interface Found {
  /** Words of this page that are the layout's own fixed words. */
  fixed: Set<W>;
  moves: { x: number; y: number; dx: number; dy: number }[];
  hit: number;
  total: number;
}

export function findMarks(page: LayoutPage, rows: Rows): Found {
  const byText = new Map<string, W[]>();
  for (const w of rows.words) if (w.t) (byText.get(w.t) ?? byText.set(w.t, []).get(w.t)!).push(w);
  const fixed = new Set<W>();
  const moves: Found['moves'] = [];
  let hit = 0;
  let total = 0;
  for (const m of page.marks) {
    total += m.n;
    const options = byText.get(m.t) ?? [...byText].filter(([t]) => sameWord(m.t, t)).flatMap(([, ws]) => ws);
    let best: W | null = null;
    let bestD = Infinity;
    for (const w of options) {
      const dx = Math.abs(w.x - m.x);
      const dy = Math.abs(midY(w) - m.y);
      if (fixed.has(w) || dx > DRIFT_X || dy > DRIFT_Y) continue;
      const d = dx * 3 + dy;
      if (d < bestD) {
        best = w;
        bestD = d;
      }
    }
    if (!best) continue;
    hit += m.n;
    fixed.add(best);
    moves.push({ x: m.x, y: m.y, dx: best.x - m.x, dy: midY(best) - m.y });
  }
  return { fixed, moves, hit, total };
}

/** How far this part of the page has moved, from the fixed words nearest to it. */
export function moveNear(at: { x: number; y: number }, moves: Found['moves']): { dx: number; dy: number; steady: boolean } {
  const near = [...moves].sort((a, b) => Math.hypot(a.x - at.x, 2 * (a.y - at.y)) - Math.hypot(b.x - at.x, 2 * (b.y - at.y))).slice(0, 5);
  const dx = median(near.map((m) => m.dx));
  const dy = median(near.map((m) => m.dy));
  const agree = near.filter((m) => Math.abs(m.dy - dy) < 0.008 && Math.abs(m.dx - dx) < 0.015).length;
  return { dx, dy, steady: agree >= 3 };
}

/** Every place a label's words follow each other in a row. */
function findLabel(rows: Rows, label: string): W[][] {
  const want = label.split(' ');
  const out: W[][] = [];
  for (const row of rows.rows) {
    const seq = row.filter((w) => w.t);
    for (let i = 0; i + want.length <= seq.length; i++) {
      const run = seq.slice(i, i + want.length);
      if (run.every((w, k) => sameWord(want[k], w.t) && (k === 0 || !gapBetween(run[k - 1], w)))) out.push(run);
    }
  }
  return out;
}

export const fromAnchor = (a: Anchor, label: Area) => ({ x: (a.side === 'left' ? right(label) : label.x) + a.dx, y: midY(label) + a.dy });

/** The words that fill the spot now, row by row. */
function fit(spot: Spot, at: { x: number; y: number }, rows: Rows, fixed: Set<W>, labelBeside: boolean): W[][] {
  const height = spot.h / Math.max(1, spot.lines);
  const want = at.y + spot.row0;
  let start = -1;
  let bestD = 0.75 * height;
  rows.rows.forEach((r, i) => {
    const d = Math.abs(midY(bounds(r)) - want);
    if (d < bestD) {
      start = i;
      bestD = d;
    }
  });
  if (start < 0) return [];

  const span = { from: at.x, to: at.x + spot.w };
  const slack = 0.4 * height;
  const take = (row: W[], first: boolean): W[] => {
    const free = row.map((w) => !fixed.has(w));
    let picked = row.flatMap((w, i) => (free[i] && right(w) > span.from + slack && w.x < span.to - slack ? [i] : []));
    if (picked.length === 0 && first && labelBeside) {
      // Right-aligned or shorter than before: the first thing after the label.
      const i = row.findIndex((w, k) => free[k] && w.x >= span.from - slack);
      if (i >= 0 && !row.slice(0, i).some((w, k) => !free[k] && w.x > span.from)) picked = [i];
    }
    if (picked.length === 0) return [];
    // Out to the end of the value on both sides: never leave half a name showing.
    let a = picked[0];
    let b = picked[picked.length - 1];
    while (b + 1 < row.length && free[b + 1] && !gapBetween(row[b], row[b + 1])) b++;
    while (a > 0 && free[a - 1] && !gapBetween(row[a - 1], row[a])) a--;
    return row.slice(a, b + 1).filter((w) => !fixed.has(w));
  };

  const first = take(rows.rows[start], true);
  if (first.length === 0) return [];
  const out = [first];
  // Carry on down: a longer address has more rows, a shorter one fewer.
  const most = spot.below ? spot.lines : spot.lines + 4;
  for (let i = start + 1; i < rows.rows.length && out.length < most; i++) {
    const row = rows.rows[i];
    const last = bounds(out[out.length - 1]);
    if (midY(bounds(row)) - midY(last) > 1.45 * Math.max(height, last.h)) break;
    // A row with its own label is the next field.
    if (row.some((w) => fixed.has(w) && w.x < span.to && right(w) > span.from - 0.45)) {
      if (row.some((w) => fixed.has(w) && right(w) <= right(last) && w.x > span.from - 0.45)) break;
    }
    const more = take(row, false);
    if (more.length === 0 || Math.abs(more[0].x - bounds(out[0]).x) > 0.02) break;
    out.push(more);
  }
  return out;
}

function placeSpot(spot: Spot, pageIndex: number, page: PageWords, rows: Rows, found: Found): Placed | null {
  const move = moveNear({ x: spot.x, y: spot.y + spot.row0 }, found.moves);
  const expected = { x: spot.x + move.dx, y: spot.y + move.dy };
  let at: { x: number; y: number } | null = null;
  let beside = false;
  let label: W[] = [];
  // The most often seen label first; a label beside beats one above.
  const anchors = [...spot.anchors].sort((a, b) => b.n - a.n || (a.side === b.side ? 0 : a.side === 'left' ? -1 : 1));
  for (const a of anchors) {
    let best = Infinity;
    for (const words of findLabel(rows, a.t)) {
      const p = fromAnchor(a, bounds(words));
      const d = Math.hypot(p.x - expected.x, p.y - expected.y);
      if (d < best && Math.abs(p.x - expected.x) < 0.12 && Math.abs(p.y - expected.y) < 0.12) {
        best = d;
        at = p;
        beside = a.side === 'left';
        label = words;
      }
    }
    if (at) break;
  }
  const labelled = at !== null;
  const sure = labelled || (spot.anchors.length === 0 && move.steady);
  at ??= expected;
  const whole: Area = { x: at.x, y: at.y, w: spot.w, h: spot.h };

  if (spot.lines === 0) return { spotId: spot.id, page: pageIndex, rects: [fromArea(whole, page)], text: '', sure };
  const lines = fit(spot, at, rows, new Set([...found.fixed, ...label]), beside);
  const words = lines.flat();
  if (words.length === 0) {
    // The label is there and nothing is beside it: the field is empty in this file.
    if (labelled) return null;
    return { spotId: spot.id, page: pageIndex, rects: [fromArea(whole, page)], text: '', sure: false };
  }
  const rects = spot.block ? [bounds([whole, ...words])] : lines.map((l) => bounds(l));
  return { spotId: spot.id, page: pageIndex, rects: rects.map((r) => fromArea(r, page)), text: words.map((w) => w.raw).join(' '), sure };
}

/** Compares one layout with a file. Null when there is nothing to compare. */
export function matchLayout(layout: Layout, pages: PageWords[], cache = new Map<number, Rows>()): Match | null {
  let hit = 0;
  let total = 0;
  let count = 0;
  const seen: { index: number; page: LayoutPage; rows: Rows; found: Found }[] = [];
  for (const [key, page] of Object.entries(layout.pages)) {
    const index = Number(key);
    if (!pages[index]) continue;
    const rows = cache.get(index) ?? toRows(pages[index]);
    cache.set(index, rows);
    const found = findMarks(page, rows);
    hit += found.hit;
    total += found.total;
    count += found.moves.length;
    seen.push({ index, page, rows, found });
  }
  if (total === 0 || count < FEWEST_MARKS) return null;
  const placed: Placed[] = [];
  for (const { index, page, rows, found } of seen) {
    for (const spot of page.spots) {
      if (spot.misses >= MAX_MISSES) continue;
      const p = placeSpot(spot, index, pages[index], rows, found);
      if (p) placed.push(p);
    }
  }
  return { layout, score: hit / total, placed: withoutRepeats(placed) };
}

/** Two spots can land on the same words (a field that moved into another's place): keep one, the surer. */
function withoutRepeats(placed: Placed[]): Placed[] {
  const area = (r: { x: number; y: number; width: number; height: number }): Area => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  const kept: Placed[] = [];
  for (const p of [...placed].sort((a, b) => Number(b.sure) - Number(a.sure))) {
    const inside = p.rects.every((r) => kept.some((k) => k.page === p.page && k.rects.some((kr) => covers(area(kr), area(r)))));
    if (!inside) kept.push(p);
  }
  return placed.filter((p) => kept.includes(p));
}

/** The layout that fits this file best, or null if none does. */
export function bestMatch(layouts: Layout[], pages: PageWords[]): Match | null {
  const cache = new Map<number, Rows>();
  let best: Match | null = null;
  for (const l of layouts) {
    const m = matchLayout(l, pages, cache);
    if (m && m.score >= SAME_LAYOUT && (!best || m.score > best.score)) best = m;
  }
  return best;
}
