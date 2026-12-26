/**
 * Learns where the person redacts, from files they have finished.
 *
 * Learning is replayed from the finished files each time (learnFrom), rather
 * than changed bit by bit, so going back and correcting an earlier file
 * corrects what was learned from it.
 */
import { bestMatch, findMarks, fromAnchor, moveNear } from './match';
import type { Anchor, Example, Layout, LayoutPage, Mark, Match, Spot } from './types';
import { bounds, canBeLabel, covers, gapBetween, midY, overlap, right, sameWord, toArea, toRows, type Area, type Rows, type W } from './words';

/** Enough to recognise a page; more only makes matching slower. */
const MOST_MARKS = 120;
const LONGEST_LABEL = 4;

interface ReadPage {
  rows: Rows;
  /** Words under a box, or that automatic checks took for a private detail. */
  personal: Set<W>;
  spots: Spot[];
}

export function learnFrom(start: Layout[], examples: Example[]): Layout[] {
  let layouts = start;
  for (const ex of examples) {
    if (ex.boxes.length === 0) continue;
    const match = bestMatch(layouts, ex.pages);
    layouts = match ? layouts.map((l) => (l === match.layout ? improve(match, ex) : l)) : [...layouts, fresh(ex)];
  }
  return layouts;
}

function fresh(ex: Example): Layout {
  const pages: Record<number, LayoutPage> = {};
  ex.pages.forEach((page, i) => {
    const read = readPage(ex, i);
    if (read.rows.words.length === 0 && read.spots.length === 0) return;
    pages[i] = { aspect: page.aspect, marks: marksOf(read), spots: read.spots };
  });
  return { id: ex.id, files: 1, kinds: kindsOf(ex), pages };
}

function improve(match: Match, ex: Example): Layout {
  const old = match.layout;
  const files = old.files + 1;
  const pages: Record<number, LayoutPage> = { ...old.pages };
  const touches = (a: Area, b: Area) => overlap(a, b) > 0.3 * Math.min(a.w * a.h, b.w * b.h);
  ex.pages.forEach((page, i) => {
    const before = old.pages[i];
    if (!before) {
      const read = readPage(ex, i);
      if (read.spots.length) pages[i] = { aspect: page.aspect, marks: marksOf(read), spots: read.spots };
      return;
    }
    const read = readPage(ex, i);
    const found = findMarks(before, read.rows);
    const usedNow = new Set<Spot>();
    const spots = before.spots.map((s) => {
      const placed = match.placed.find((p) => p.page === i && p.spotId === s.id);
      if (!placed) return s; // empty in this file: says nothing either way
      const areas = placed.rects.map((r) => toArea(r, page));
      const now = read.spots.find((n) => !usedNow.has(n) && areas.some((a) => touches(a, n)));
      const undecided = ex.open?.some((o) => o.page === i && areas.some((a) => touches(a, toArea(o.rect, page))));
      if (!now && undecided) return s;
      if (!now) return placed.sure ? { ...s, misses: s.misses + 1 } : s;
      usedNow.add(now);
      return {
        ...s,
        misses: 0,
        w: Math.max(s.w, now.w),
        lines: Math.max(s.lines, now.lines),
        h: Math.max(s.h, now.h),
        below: s.below && now.below,
        block: s.block || now.block,
        anchors: joinAnchors(s.anchors, now.anchors),
      };
    });
    for (const n of read.spots) {
      if (usedNow.has(n)) continue;
      // Written down as if this file's rows sat where the first file's did.
      const m = moveNear({ x: n.x, y: n.y }, found.moves.map((v) => ({ x: v.x + v.dx, y: v.y + v.dy, dx: v.dx, dy: v.dy })));
      spots.push({ ...n, x: n.x - m.dx, y: n.y - m.dy });
    }
    // A fixed word is one that keeps turning up; anything else was that person's data.
    const fixedText = [...found.fixed];
    const marks = before.marks
      .map((k): Mark => ({ ...k, n: k.n + (fixedText.some((w) => !read.personal.has(w) && sameWord(k.t, w.t) && Math.abs(w.x - k.x) < 0.05) ? 1 : 0) }))
      .filter((k) => k.n >= files / 2);
    pages[i] = { ...before, marks, spots };
  });
  const kindsNow = kindsOf(ex);
  const kindsSeen = new Set(ex.found.map((f) => f.category));
  return { ...old, files, pages, kinds: [...new Set([...old.kinds.filter((k) => !kindsSeen.has(k) || kindsNow.includes(k)), ...kindsNow])] };
}

function joinAnchors(a: Anchor[], b: Anchor[]): Anchor[] {
  const out = a.map((x) => ({ ...x }));
  for (const n of b) {
    const same = out.find((x) => x.t === n.t && x.side === n.side);
    if (same) same.n++;
    else if (out.length < 4) out.push(n);
  }
  return out;
}

/** A kind counts only if every one found was redacted: leaving one visible was a choice. */
function kindsOf(ex: Example): string[] {
  const all = new Map<string, boolean>();
  for (const f of ex.found) all.set(f.category, (all.get(f.category) ?? true) && f.redacted);
  return [...all].flatMap(([k, yes]) => (yes ? [k] : []));
}

function marksOf(read: ReadPage): Mark[] {
  return read.rows.words
    .filter((w) => !read.personal.has(w) && w.t.length >= 2 && canBeLabel(w.t))
    .slice(0, MOST_MARKS)
    .map((w) => ({ t: w.t, x: w.x, y: midY(w), n: 1 }));
}

function readPage(ex: Example, index: number): ReadPage {
  const page = ex.pages[index];
  const rows = toRows(page);
  const boxes = ex.boxes.filter((b) => b.page === index).map((b) => ({ area: toArea(b.rect, page), group: b.group }));
  const boxed = new Set(rows.words.filter((w) => boxes.some((b) => covers(b.area, w))));
  const personal = new Set(boxed);
  for (const f of ex.found) {
    if (f.page !== index) continue;
    const areas = f.rects.map((r) => toArea(r, page));
    for (const w of rows.words) if (areas.some((a) => covers(a, w))) personal.add(w);
  }
  const spots = joinRows(boxes, rows, boxed).map((area, n) => makeSpot(`${ex.id}-${index}-${n}`, area, rows, boxed, personal));
  return { rows, personal, spots };
}

/**
 * An address is often several boxes, one a row. They are one spot: the next
 * person's address may have more rows or fewer.
 */
function joinRows(boxes: { area: Area; group?: string }[], rows: Rows, boxed: Set<W>): Area[] {
  const left = [...boxes].sort((a, b) => a.area.y - b.area.y || a.area.x - b.area.x);
  const out: { area: Area; last: Area; group?: string }[] = [];
  for (const b of left) {
    const height = Math.min(b.area.h, 0.04);
    const host = out.find((o) => {
      if (o.group && o.group === b.group) return true;
      const gap = b.area.y - (o.last.y + o.last.h);
      if (gap > 0.6 * height || b.area.y <= o.last.y + 0.3 * o.last.h || Math.abs(b.area.x - o.last.x) > 0.02) return false;
      // Its own label on the same row makes it its own field.
      const row = rows.rows.find((r) => r.some((w) => boxed.has(w) && covers(b.area, w)));
      return !!row && !row.some((w) => !boxed.has(w) && canBeLabel(w.t) && right(w) <= b.area.x + 0.5 * w.w);
    });
    if (host) {
      host.area = bounds([host.area, b.area]);
      host.last = b.area;
    } else out.push({ area: b.area, last: b.area, group: b.group });
  }
  return out.map((o) => o.area);
}

function makeSpot(id: string, area: Area, rows: Rows, boxed: Set<W>, personal: Set<W>): Spot {
  const inside = rows.rows.map((r) => r.filter((w) => covers(area, w))).filter((r) => r.length > 0);
  const base = { id, ...area, misses: 0 };
  if (inside.length === 0) return { ...base, lines: 0, row0: area.h / 2, below: true, block: true, anchors: anchorsFor(area, area.y + area.h / 2, rows, personal) };
  // Measured from the words, not from how loosely the box was drawn.
  const text = bounds(inside.flat());
  const block = inside.some((r) => r.some((w, i) => i > 0 && gapBetween(r[i - 1], w)));
  const tight = block ? area : text;
  const row0 = midY(bounds(inside[0])) - tight.y;
  const lastRow = inside[inside.length - 1][0].row;
  const next = rows.rows[lastRow + 1];
  const below =
    !!next &&
    midY(bounds(next)) - midY(bounds(inside[inside.length - 1])) < 1.45 * bounds(inside[inside.length - 1]).h &&
    next.some((w) => !boxed.has(w) && Math.abs(w.x - text.x) < 0.02);
  return { ...base, ...tight, lines: inside.length, row0, below, block, anchors: anchorsFor(tight, tight.y + row0, rows, personal) };
}

/** The label beside the spot, and the one above it. */
function anchorsFor(area: Area, firstRow: number, rows: Rows, personal: Set<W>): Anchor[] {
  const out: Anchor[] = [];
  const usable = (w: W) => !personal.has(w) && canBeLabel(w.t);
  const add = (side: Anchor['side'], words: W[]) => {
    if (words.length === 0) return;
    const b = bounds(words);
    const at = fromAnchor({ t: '', side, dx: 0, dy: 0, n: 1 }, b);
    out.push({ t: words.map((w) => w.t).join(' '), side, dx: area.x - at.x, dy: area.y - at.y, n: 1 });
  };

  const row = rows.rows.find((r) => Math.abs(midY(bounds(r)) - firstRow) < 0.4 * r[0].h);
  if (row) {
    const words = row.filter((w) => w.t && right(w) <= area.x + 0.5 * w.w);
    const label: W[] = [];
    for (let i = words.length - 1; i >= 0 && label.length < LONGEST_LABEL; i--) {
      if (!usable(words[i]) || (label.length && gapBetween(words[i], label[0]))) break;
      label.unshift(words[i]);
    }
    add('left', label);
  }
  for (let i = rows.rows.length - 1; i >= 0; i--) {
    const r = rows.rows[i];
    const mid = midY(bounds(r));
    if (mid >= firstRow - 0.4 * r[0].h) continue;
    if (firstRow - mid > 0.06) break;
    const over = r.filter((w) => w.t && w.x < right(area) && right(w) > area.x);
    if (over.length === 0) continue;
    const label: W[] = [];
    for (const w of over) {
      if (!usable(w) || label.length >= LONGEST_LABEL || (label.length && gapBetween(label[label.length - 1], w))) break;
      label.push(w);
    }
    add('above', label);
    break;
  }
  return out;
}
