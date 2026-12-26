import { toDisplayedRect, toUnrotatedRect } from '../geometry/coords';
import type { NormalizedRect } from '../types/redaction';
import type { PageWords } from './types';

/** A word in page-height units (see types.ts), with its cleaned-up text. */
export interface W {
  t: string;
  raw: string;
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
}

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Rows {
  words: W[];
  /** Rows top to bottom, each left to right. */
  rows: W[][];
}

export const midY = (a: { y: number; h: number }) => a.y + a.h / 2;
export const right = (a: { x: number; w: number }) => a.x + a.w;

/** "Name:" -> "name", "(PAN)" -> "pan", ":" -> "". */
export function clean(s: string): string {
  return s.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** Only plain words can be labels: anything with a digit is somebody's data. */
export const canBeLabel = (t: string) => /^\p{L}[\p{L}\p{M}/.&'’-]*$/u.test(t);

export function toArea(r: NormalizedRect, page: PageWords): Area {
  const d = toDisplayedRect(r, page.rotation);
  return { x: d.x * page.aspect, y: d.y, w: d.width * page.aspect, h: d.height };
}

export function fromArea(a: Area, page: PageWords): NormalizedRect {
  const x1 = Math.max(0, a.x / page.aspect);
  const y1 = Math.max(0, a.y);
  const x2 = Math.min(1, right(a) / page.aspect);
  const y2 = Math.min(1, a.y + a.h);
  return toUnrotatedRect({ x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) }, page.rotation);
}

/**
 * Groups the page's words into printed rows by where they sit, not by the
 * order the PDF draws them (a table's columns are often drawn one by one).
 */
export function toRows(page: PageWords): Rows {
  const words: W[] = page.words.map((w) => ({ ...toArea(w.rect, page), raw: w.text, t: clean(w.text), row: 0 }));
  words.sort((a, b) => midY(a) - midY(b));
  const rows: W[][] = [];
  let mid = -1;
  for (const w of words) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(midY(w) - mid) < 0.35 * Math.min(w.h, row[0].h)) {
      row.push(w);
      mid += (midY(w) - mid) / row.length;
    } else {
      rows.push([w]);
      mid = midY(w);
    }
  }
  rows.forEach((r, i) => {
    r.sort((a, b) => a.x - b.x);
    for (const w of r) w.row = i;
  });
  return { words, rows };
}

/** Is there a clear gap (a new column) between two neighbours in a row? Word boxes carry a small margin, so touching words overlap. */
export const gapBetween = (a: W, b: W) => b.x - right(a) > 0.35 * Math.max(a.h, b.h);

export function overlap(a: Area, b: Area): number {
  const w = Math.min(right(a), right(b)) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** At least half of the word is under the area. */
export const covers = (a: Area, w: Area) => overlap(a, w) >= 0.5 * w.w * w.h;

/** The same label, forgiving one misread letter in longer words (scans). */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

export function bounds(areas: Area[]): Area {
  const x = Math.min(...areas.map((a) => a.x));
  const y = Math.min(...areas.map((a) => a.y));
  return { x, y, w: Math.max(...areas.map(right)) - x, h: Math.max(...areas.map((a) => a.y + a.h)) - y };
}

export function median(ns: number[]): number {
  const s = [...ns].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}
