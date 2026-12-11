import { GIVEN_NAMES, NEVER_IN_A_NAME, SURNAMES } from './indianNameList';
import { nameScore } from './nameModel';
import { isPlaceName } from './pincodes';

/**
 * Finds Indian names written anywhere on a page, with no "Name:" label
 * needed: "Rohan Mehta", "ROHAN SURESH MEHTA", "R. Venkatesh", "K S Ramesh",
 * "Gurpreet Kaur", "Mohammed Irfan Shaikh".
 *
 * How it decides, using the bundled list of common names (indianNameList.ts):
 *  - 2 to 4 capitalised words in a row on one line (Title Case or CAPITALS),
 *    every word a known first name or surname, at least one a first name;
 *  - or initials ("R.", "K S") next to at least one known name;
 *  - and not followed straight away by another capitalised word that isn't a
 *    name ("Kiran Kumar Motors" is a business) or by a place word ("Patel Road").
 *
 * Words not on the list are backed up by the tiny name model (nameModel.ts):
 *  - next to a known name, a word the model scores 0.9 or more counts
 *    ("Rohan Bhabor", "Sneha Dabhade");
 *  - a name with no known word at all needs every word at 0.98 or more.
 * Those are marked byModel, so the suggestion can say it's a likely name,
 * not a listed one. A model guess that is exactly the name of a place
 * (pincodes.ts: "Rani Bagh", "Haji Ali") is dropped.
 *
 * It suggests; the person decides. It can't know every name, and a few
 * streets or shops named after people will show up as suggestions.
 */
export function findIndianNames(text: string): { start: number; end: number; byModel: boolean }[] {
  const tokens: Token[] = [];
  for (const m of text.matchAll(/[A-Za-z][A-Za-z'’-]*\.?/g)) tokens.push(toToken(m[0], m.index));

  const found: { start: number; end: number; byModel: boolean }[] = [];
  let i = 0;
  while (i < tokens.length) {
    let matched = 0;
    // Longest run first, so "Rohan Suresh Mehta" beats "Rohan Suresh".
    for (let len = Math.min(5, tokens.length - i); len >= 2; len--) {
      const run = tokens.slice(i, i + len);
      if (!together(text, run)) continue;
      if (!isName(run)) continue;
      const next = tokens[i + len];
      if (next && together(text, [run[len - 1], next]) && endsName(next)) continue;
      const byModel = !run.every((t) => t.initial || known(t));
      // A name the model guessed that is exactly a place in India Post's list
      // ("Rani Bagh", "Haji Ali") is a place. Names fully on the list stay:
      // "Tara Devi" is a place and a person.
      if (byModel && isPlaceName(text.slice(run[0].start, run[len - 1].end))) continue;
      found.push({ start: run[0].start, end: run[len - 1].end, byModel });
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
  word: string; // lower case, no dots or apostrophes
  capitalised: boolean;
  initial: boolean;
  dotted: boolean;
}

function toToken(raw: string, start: number): Token {
  const dotted = raw.endsWith('.');
  const bare = dotted ? raw.slice(0, -1) : raw;
  const word = bare.toLowerCase().replace(/['’-]/g, '');
  const rest = bare.slice(1).replace(/['’-]/g, '');
  const capitalised = /[A-Z]/.test(bare[0]) && (rest === '' || rest === rest.toLowerCase() || rest === rest.toUpperCase() || /^[A-Z]?[a-z]+$/.test(rest));
  const initial = bare.length === 1;
  // A full stop belongs to an initial ("R."), not to a word ending a sentence.
  return { start, end: start + (initial ? raw.length : bare.length), word, capitalised, initial, dotted: initial && dotted };
}

/** The words sit on one line, a space or two apart. */
function together(text: string, run: Token[]): boolean {
  for (let k = 1; k < run.length; k++) {
    if (!/^[ \t]{1,2}$/.test(text.slice(run[k - 1].end, run[k].start))) return false;
  }
  return true;
}

const known = (t: Token) => !t.initial && (GIVEN_NAMES.has(t.word) || SURNAMES.has(t.word)) && !NEVER_IN_A_NAME.has(t.word);
const given = (t: Token) => !t.initial && GIVEN_NAMES.has(t.word);

/**
 * Backup for words not on the list: the tiny name model (nameModel.ts).
 * PAIRED: next to a known name ("Rohan Bhabor", "Sneha Dabhade").
 * ALONE: a whole name of words the list doesn't have; needs more certainty.
 */
export const MODEL_PAIRED = 0.9;
export const MODEL_ALONE = 0.98;
const modelSays = (t: Token, threshold: number) => !t.initial && t.word.length >= 3 && !NEVER_IN_A_NAME.has(t.word) && nameScore(t.word) >= threshold;
const nameLike = (t: Token) => known(t) || modelSays(t, MODEL_PAIRED);

function isName(run: Token[]): boolean {
  if (!run.every((t) => t.capitalised)) return false;
  // Initials may lead ("K S Ramesh") or trail ("Ramesh K."), but not sit in the middle.
  let a = 0;
  while (a < run.length && run[a].initial) a++;
  let b = run.length;
  while (b > a && run[b - 1].initial) b--;
  const core = run.slice(a, b);
  const initials = run.length - core.length;
  if (core.length === 0 || initials > 3) return false;
  if (initials > 0) {
    if (!core.every(known)) return false;
    // "A" and "I" without a full stop are usually words, not initials.
    if (run.some((t) => t.initial && !t.dotted && (t.word === 'a' || t.word === 'i'))) return false;
    return core.some(given) || run.some((t) => t.initial && t.dotted);
  }
  if (core.length < 2) return false;
  if (core.every(known)) return core.some(given);
  // Words not on the list: next to a known name, or all very name-like.
  if (core.some(known)) return core.every(nameLike);
  return core.length <= 3 && core.every((t) => modelSays(t, MODEL_ALONE));
}

/** A capitalised word right after the name that makes it something else: a shop, a road, a company. */
function endsName(next: Token): boolean {
  if (NEVER_IN_A_NAME.has(next.word)) return true;
  return next.capitalised && !next.initial && !nameLike(next);
}
