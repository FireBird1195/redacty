import { COMMON_WORD_NAMES, GLOBAL_GIVEN, GLOBAL_SURNAMES, TOP_GIVEN } from './globalNameList';
import { GIVEN_NAMES, NEVER_IN_A_NAME, SURNAMES } from './indianNameList';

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
  for (const m of text.matchAll(/[A-Za-z][A-Za-z'’-]*\.?/g)) tokens.push(toToken(m[0], m.index));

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
  const bare = dotted ? raw.slice(0, -1) : raw;
  const initial = bare.length === 1;
  const parts = bare.toLowerCase().split(/[-]/).map((p) => p.replace(/['’]/g, ''));
  // Each part capitalised: "Lopez-Garcia", "O'Connell", "McDonald", "SMITH".
  const capitalised = bare.split('-').every((p) => /^[A-Z](?:[a-z'’]*[A-Z]?[a-z]+|[A-Z'’]*)$/.test(p) || /^[A-Z]$/.test(p));
  return { start, end: start + (initial ? raw.length : bare.length), word: parts.join(''), parts, capitalised, initial };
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
