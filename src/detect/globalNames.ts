import { COMMON_WORDS } from './commonWords';
import { COMMON_WORD_NAMES, GLOBAL_GIVEN, GLOBAL_SURNAMES, TOP_GIVEN } from './globalNameList';
import { GIVEN_NAMES, NEVER_IN_A_NAME, SURNAMES } from './indianNameList';
import { isPlaceName } from './pincodes';

/**
 * Finds names written the Western way, first name first, anywhere on a page,
 * with no "Name:" label: "Emily Carter", "James R. Whitaker", "MARIA
 * GONZALEZ", "Sofia Lopez-Garcia".
 *
 * The Indian finder (indianNames.ts) covers Indian names in any order. This
 * one uses the US census lists (globalNameList.ts), which hold first names
 * and surnames of every origin, and is stricter about shape:
 *  - a first name, then up to two middle names or initials, then a surname;
 *  - all on one line, all capitalised (Title Case or CAPITALS);
 *  - at least one word that isn't also an ordinary English word, unless the
 *    first name is one of the most common ones ("Mark Price" is a name,
 *    "Grant Price" or "Rich Brown" may be a heading);
 *  - not followed by a capitalised word that makes it something else
 *    ("Morgan Stanley Bank", "Jackson Street").
 *
 * Hyphenated surnames count when every part is a name ("Lopez-Garcia").
 */
export function findGlobalNames(text: string): { start: number; end: number }[] {
  const tokens: Token[] = [];
  for (const m of text.matchAll(LATIN_WORD)) tokens.push(toToken(m[0], m.index));

  const found: { start: number; end: number }[] = [];
  let i = 0;
  while (i < tokens.length) {
    let matched = 0;
    for (let len = Math.min(4, tokens.length - i); len >= 2; len--) {
      const run = tokens.slice(i, i + len);
      if (!together(text, run) || !isName(run)) continue;
      const next = tokens[i + len];
      if (next && together(text, [run[len - 1], next]) && endsName(next)) continue;
      found.push({ start: run[0].start, end: run[len - 1].end });
      matched = len;
      break;
    }
    i += matched || 1;
  }
  return found;
}

/** A word in Latin letters, accents included: "García", "Zoë". */
export const LATIN_WORD = /[A-Za-zÀ-ÖØ-öø-ž][A-Za-zÀ-ÖØ-öø-ž'’-]*\.?/g;

/** "García" to "Garcia": the name lists have no accents. */
export function withoutAccents(word: string): string {
  if (/^[\x20-\x7e’]*$/.test(word)) return word;
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e’]/g, (c) => (c === c.toLowerCase() ? 'o' : 'O'));
}

interface Token {
  start: number;
  end: number;
  word: string;
  parts: string[];
  capitalised: boolean;
  initial: boolean;
}

function toToken(raw: string, start: number): Token {
  const dotted = raw.endsWith('.');
  const bare = withoutAccents(dotted ? raw.slice(0, -1) : raw);
  const initial = bare.length === 1;
  const parts = bare.toLowerCase().split(/[-]/).map((p) => p.replace(/['’]/g, ''));
  // Each part capitalised: "Lopez-Garcia", "O'Connell", "McDonald", "SMITH".
  const capitalised = bare.split('-').every((p) => /^[A-Z](?:[a-z'’]*[A-Z]?[a-z]+|[A-Z'’]*)$/.test(p) || /^[A-Z]$/.test(p));
  return { start, end: start + (initial || !dotted ? raw.length : raw.length - 1), word: parts.join(''), parts, capitalised, initial };
}

function together(text: string, run: Token[]): boolean {
  for (let k = 1; k < run.length; k++) if (!/^[ \t]{1,2}$/.test(text.slice(run[k - 1].end, run[k].start))) return false;
  return true;
}

const isGiven = (t: Token) => !t.initial && t.parts.length === 1 && (GLOBAL_GIVEN.has(t.word) || GIVEN_NAMES.has(t.word)) && !NEVER_IN_A_NAME.has(t.word);
const isSurname = (t: Token) =>
  !t.initial && t.parts.every((p) => p.length >= 2 && (GLOBAL_SURNAMES.has(p) || SURNAMES.has(p) || GLOBAL_GIVEN.has(p)) && !NEVER_IN_A_NAME.has(p));
const ordinary = (t: Token) => t.parts.every((p) => COMMON_WORD_NAMES.has(p));

function isName(run: Token[]): boolean {
  if (!run.every((t) => t.capitalised)) return false;
  const first = run[0];
  const last = run[run.length - 1];
  if (!isGiven(first) || !isSurname(last)) return false;
  // Middle: names or initials ("James R. Whitaker", "Mary Ann Smith").
  for (const t of run.slice(1, -1)) if (!t.initial && !isGiven(t) && !isSurname(t)) return false;
  const words = run.filter((t) => !t.initial);
  if (words.every(ordinary) && !TOP_GIVEN.has(first.word)) return false;
  return true;
}

function endsName(next: Token): boolean {
  if (NEVER_IN_A_NAME.has(next.word)) return true;
  return next.capitalised && !next.initial && !isSurname(next) && !isGiven(next);
}

/**
 * A clear first name with a surname no list has: "Imran Dhobi", "Eleanor
 * Whitcombe". No list holds every surname, so the shape has to carry it:
 *  - Title Case, two words, or three with an initial or a known name between;
 *  - the first is a first name that isn't also an everyday word or a place;
 *  - the last isn't an everyday word, a place or part of a company name;
 *  - no other capitalised word touches either end, so "Lincoln Memorial
 *    Trust" and "Contact Victoria Regatta Club" are left alone.
 */
export function findLikelyNames(text: string): { start: number; end: number }[] {
  const tokens: Token[] = [];
  for (const m of text.matchAll(LATIN_WORD)) {
    const t = toToken(m[0].replace(/['’]s\.?$/, ''), m.index);
    tokens.push(t);
  }
  const titleCase = (t: Token) => t.capitalised && !t.initial && text.slice(t.start, t.end) !== text.slice(t.start, t.end).toUpperCase();
  const everyday = (w: string) => COMMON_WORDS.has(w) || COMMON_WORD_NAMES.has(w) || NEVER_IN_A_NAME.has(w) || isPlaceName(w);
  const found: { start: number; end: number }[] = [];
  for (let i = 0; i + 1 < tokens.length; i++) {
    const first = tokens[i];
    if (!titleCase(first) || first.word.length < 4 || !isGiven(first) || COMMON_WORD_NAMES.has(first.word) || (everyday(first.word) && !TOP_GIVEN.has(first.word))) continue;
    const before = tokens[i - 1];
    if (before?.capitalised && together(text, [before, first]) && !COMMON_WORDS.has(before.word)) continue;
    const middle = tokens[i + 1].initial || (isGiven(tokens[i + 1]) && tokens[i + 2] && titleCase(tokens[i + 2]) && together(text, [tokens[i + 1], tokens[i + 2]])) ? 1 : 0;
    const surname = tokens[i + 1 + middle];
    if (!surname || !titleCase(surname) || surname.word.length < 4 || surname.parts.some(everyday)) continue;
    const run = tokens.slice(i, i + 2 + middle);
    if (!run.every((t) => t.capitalised) || !together(text, run)) continue;
    const next = tokens[i + 2 + middle];
    if (next?.capitalised && together(text, [surname, next])) continue;
    found.push({ start: first.start, end: surname.end });
    i += 1 + middle;
  }
  return found;
}
