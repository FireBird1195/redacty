import type { TextRun } from '../pdf/text';

/**
 * Rebuilds searchable page text from the pieces PDF.js gives us, while
 * remembering where every character came from.
 *
 * Why this matters: an identifier like "ABCPT1234Q" may be stored as three
 * separate pieces ("ABCPT", "1234", "Q"). If we searched each piece on its
 * own, we'd miss it. So we join pieces into one string, decide whether a gap
 * between pieces is a real space, and keep a map from each character back to
 * (piece, character position) so a match can be turned into a box on the page.
 *
 * Normalisation (NFKC) also turns look-alike characters into plain ones:
 * full-width digits "１２３" become "123", non-breaking spaces become spaces,
 * and various dashes become "-". Without this, regexes miss real identifiers.
 */
export interface CharSource {
  run: number;
  /** Character position within the run's original string. */
  index: number;
}

export interface PageText {
  text: string;
  /** For each character of `text`: its source, or null for an inserted space or line break. */
  sources: (CharSource | null)[];
}

const DASHES = /[‐-―−﹘﹣－]/g;
const SPACES = /[  -​  　]/g;

export function normalizeChar(ch: string): string {
  return ch.normalize('NFKC').replace(DASHES, '-').replace(SPACES, ' ');
}

/** Same line if their vertical centres are close relative to font size. */
function sameLine(a: TextRun, b: TextRun): boolean {
  const ca = (a.box.top + a.box.bottom) / 2;
  const cb = (b.box.top + b.box.bottom) / 2;
  return Math.abs(ca - cb) < 0.5 * Math.max(a.size, b.size);
}

export function buildPageText(runs: TextRun[]): PageText {
  let text = '';
  const sources: (CharSource | null)[] = [];
  const push = (s: string, src: CharSource | null) => {
    text += s;
    for (let i = 0; i < s.length; i++) sources.push(src);
  };

  runs.forEach((run, r) => {
    if (r > 0 && run.str.length > 0) {
      const prev = runs[r - 1];
      const lastChar = text[text.length - 1];
      if (prev.hasEOL || !sameLine(prev, run)) {
        if (lastChar !== '\n') push('\n', null);
      } else {
        // On the same line: insert a space only for a visible gap.
        const gap = run.box.left - prev.box.right;
        const size = Math.max(prev.size, run.size);
        const separate = run.isWord || gap > 0.15 * size;
        // A wide gap is a column break ("Address ...      Pay date ..."): mark
        // it with a tab, so a value never runs on into the next column.
        if (gap > 2 * size && lastChar !== '\t') {
          if (lastChar === ' ') {
            text = text.slice(0, -1);
            sources.pop();
          }
          push('\t', null);
        } else if (separate && lastChar !== ' ' && lastChar !== '\t' && run.str[0] !== ' ') push(' ', null);
      }
    }
    for (let i = 0; i < run.str.length; i++) push(normalizeChar(run.str[i]), { run: r, index: i });
    if (run.hasEOL && run.str.length > 0) push('\n', null);
  });

  return { text, sources };
}

/** True if the page has essentially no extractable text (likely a scan). */
export function looksLikeNoText(runs: TextRun[]): boolean {
  const chars = runs.reduce((n, r) => n + r.str.replace(/\s/g, '').length, 0);
  return chars < 3;
}
