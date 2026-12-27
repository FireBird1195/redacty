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

/** Hindi digits ०-९, one for one. */
const HINDI_DIGIT = /[\u0966-\u096f]/g;

export function normalizeChar(ch: string): string {
  return ch
    .normalize('NFKC')
    .replace(DASHES, '-')
    .replace(SPACES, ' ')
    .replace(HINDI_DIGIT, (d) => String(d.charCodeAt(0) - 0x966));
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

/** Everyday words as Kruti Dev and similar old Hindi fonts store them: के, का, की, है, में, और, नाम, पता... */
const OLD_HINDI_FONT = new Set(['ds', 'dk', 'dh', 'dks', 'gS', 'gSa', 'esa', 'vkSj', 'ls', 'uke', 'irk', 'firk', 'tUe', 'frfFk', 'Jh', 'Jherh', 'izek.k', 'fnukad', 'eksckby']);

/**
 * True if the page's text can't be trusted on its own, though it has some.
 *
 * Hindi in a PDF is stored as shapes, and many programs don't store which
 * letters the shapes stand for, or store them in the wrong order. Old Hindi
 * fonts store English letters that only look like Hindi on the page. Such a
 * page is read from its text and also as a picture.
 */
export function needsPictureReading(runs: TextRun[]): boolean {
  let letters = 0;
  let hindi = 0;
  let unknown = 0;
  const old = new Set<string>();
  for (const run of runs) {
    for (const c of run.str) {
      if (/\s/.test(c)) continue;
      letters++;
      if (c >= '\u0900' && c <= '\u097f') hindi++;
      else if (c === '\ufffd' || c < ' ' || (c >= '\ue000' && c <= '\uf8ff')) unknown++;
    }
    for (const w of run.str.split(/[\s,:]+/)) if (OLD_HINDI_FONT.has(w)) old.add(w);
  }
  // A few unknown shapes are bullets and logos.
  return hindi >= 5 || (unknown >= 10 && unknown > letters * 0.05) || old.size >= 3;
}

/** True if the page has essentially no extractable text (likely a scan). */
export function looksLikeNoText(runs: TextRun[]): boolean {
  const chars = runs.reduce((n, r) => n + r.str.replace(/\s/g, '').length, 0);
  return chars < 3;
}
