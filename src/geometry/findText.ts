/**
 * Find a word, name or number on a page, so every place it appears can be
 * redacted at once. Works on the page's words (from its text or from the image
 * reader), and like every other way of redacting it always covers whole words.
 *
 * Capitals, curly quotes and line breaks don't matter, and a number is found
 * however it is spaced: "44177025" finds "4417 7025".
 */
import type { NormalizedRect } from '../types/redaction';
import { selectionRects, type SelectableWord } from './textSelect';

export interface Found {
  /** First and last word, by place on the page. */
  from: number;
  to: number;
  text: string;
  rects: NormalizedRect[];
}

const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑–—]/g, '-');

const isLetter = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{M}\p{N}]/u.test(ch);
const isDigit = (ch: string | undefined) => ch !== undefined && ch >= '0' && ch <= '9';

/** Mostly digits: an account or phone number, which may be spaced differently on the page. */
const isNumber = (q: string) => {
  const digits = q.replace(/\D/g, '').length;
  return digits >= 4 && digits >= q.replace(/[\s\-./()+]/g, '').length / 2;
};

/** The words as one text, and which word each character came from. */
function joined(words: SelectableWord[], gaps: boolean): { text: string; word: number[] } {
  let text = '';
  const word: number[] = [];
  words.forEach((w, i) => {
    let t = plain(w.text);
    if (!gaps) t = t.replace(/[\s\-./()]/g, '');
    else if (text) {
      text += ' ';
      word.push(i);
    }
    text += t;
    for (let k = 0; k < t.length; k++) word.push(i);
  });
  return { text, word };
}

/** "Whole words only" also takes a name with 's after it. */
function isWhole(text: string, start: number, end: number): boolean {
  const before = text[start - 1];
  const after = text[end];
  return !(isLetter(text[start]) && isLetter(before)) && !(isLetter(text[end - 1]) && isLetter(after));
}

/**
 * Every place `query` appears on the page. `part`: also inside longer words
 * ("ann" in "annual"), which is only wanted when there is nothing better.
 */
export function findOnPage(words: SelectableWord[], query: string, part = false): Found[] {
  const q = plain(query).trim().replace(/\s+/g, ' ');
  if (q.replace(/[^\p{L}\p{N}]/gu, '').length < 2) return [];
  const number = isNumber(q);
  const needle = number ? q.replace(/[\s\-./()]/g, '') : q;
  const { text, word } = joined(words, !number);
  const out: Found[] = [];
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    // With the gaps taken out, only the word edges say where a number starts.
    const whole = number ? !(isDigit(text[at - 1]) && word[at - 1] === word[at]) && !(isDigit(text[end]) && word[end] === word[end - 1]) : isWhole(text, at, end);
    if (!whole && !part) continue;
    const from = word[at];
    const to = word[end - 1];
    if (out.length && from <= out[out.length - 1].to) continue;
    out.push({
      from,
      to,
      text: words
        .slice(from, to + 1)
        .map((w) => w.text)
        .join(' '),
      rects: selectionRects(words, from, to),
    });
  }
  return out;
}

/** The words around a find, so the person can tell one place from another. */
export function around(words: SelectableWord[], { from, to }: Found, reach = 4): { before: string; after: string } {
  const say = (list: SelectableWord[]) => list.map((w) => w.text).join(' ');
  return { before: say(words.slice(Math.max(0, from - reach), from)), after: say(words.slice(to + 1, to + 1 + reach)) };
}
