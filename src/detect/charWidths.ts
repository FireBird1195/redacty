/**
 * Estimating where a character sits inside a piece of text.
 *
 * PDF.js tells us where a piece of text starts and how wide the whole piece
 * is, but not where each letter is. Splitting the width equally per character
 * is wrong for proportional fonts: in "Email: a", the "m" is almost 4x as wide
 * as the "i". Our tests caught a box that started 4 points too far right
 * because of this, which would have left part of the first letter visible.
 *
 * So we weight characters by their width in Helvetica (a typical sans-serif,
 * from its public font metrics, in 1/1000 em). Real documents use other fonts,
 * so this is still an estimate; match.ts adds a safety margin on top.
 * Digits are the same width in almost every font, which helps: most
 * identifiers we look for are digit-heavy.
 */
const WIDTHS: Record<string, number> = {
  ' ': 278, '!': 278, '"': 355, '#': 556, $: 556, '%': 889, '&': 667, "'": 191, '(': 333, ')': 333,
  '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278, ':': 278, ';': 278, '<': 584, '=': 584,
  '>': 584, '?': 556, '@': 1015, '[': 278, '\\': 278, ']': 278, '^': 469, _: 556, '`': 333, '{': 334,
  '|': 260, '}': 334, '~': 584,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833,
  N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222, m: 833,
  n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
};
const DEFAULT_WIDTH = 556; // digits, and anything not in the table

export const charWeight = (ch: string) => WIDTHS[ch] ?? DEFAULT_WIDTH;

/**
 * Conservative span: the union of two estimates, one using Helvetica-like
 * letter widths and one assuming every letter is the same width (true for
 * monospaced fonts like Courier, roughly true for many fonts). Our tests
 * showed that either estimate alone can miss in some fonts; the union covered
 * every case, at the cost of a slightly wider box.
 */
export function conservativeCharSpan(str: string, start: number, endInclusive: number): { from: number; to: number } {
  const weighted = charSpan(str, start, endInclusive);
  const n = Math.max(1, str.length);
  return {
    from: Math.min(weighted.from, start / n),
    to: Math.max(weighted.to, (endInclusive + 1) / n),
  };
}

/**
 * Fraction of the string's width before character `start`, and up to the end
 * of character `endInclusive`. Example: in "PAN: ABC", where does "ABC" start?
 */
export function charSpan(str: string, start: number, endInclusive: number): { from: number; to: number } {
  let total = 0;
  let before = 0;
  let through = 0;
  for (let i = 0; i < str.length; i++) {
    const w = charWeight(str[i]);
    total += w;
    if (i < start) before += w;
    if (i <= endInclusive) through += w;
  }
  return total === 0 ? { from: 0, to: 1 } : { from: before / total, to: through / total };
}
