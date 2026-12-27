import { COMMON_WORDS } from './commonWords';
import { findInOtherScript } from './crossScript';
import { COMMON_WORD_NAMES, GLOBAL_GIVEN } from './globalNameList';
import { LATIN_WORD, withoutAccents } from './globalNames';
import { GIVEN_NAMES, NEVER_IN_A_NAME } from './indianNameList';
import { isPlaceName } from './pincodes';

/**
 * Finds the other places a person is mentioned, once their name is known.
 *
 * A contract names someone in full once and then writes "Eleanor's deposit",
 * "Ms Whitcombe", "E. Whitcombe" or "Whitcombe, E.". Hiding only the first
 * leaves the person named on every other page. So the names already found on
 * the page (or on other pages) are looked up again in their other forms:
 *
 *  - the full name in any order, with or without its middle names, also when
 *    it is broken over two lines;
 *  - initials and one full word: "E. Whitcombe", "Whitcombe, E.";
 *  - one word alone, "Eleanor", when that word is not also an everyday word
 *    or a place, and no other capitalised word touches it ("Whitcombe House");
 *  - a surname known only from "Ms Whitcombe" with a first name before it.
 *
 *  - the same name in the other script: "त्रिलोक सिंह" and "Trilok Singh"
 *    (crossScript.ts).
 *
 * Hindi names are looked up in full only: many first names are also everyday
 * words (आशा is hope, प्रकाश is light).
 *
 * Nothing is remembered between files.
 */
export interface KnownName {
  text: string;
  /** Found by a weaker check: only its full form is looked up, never one word of it. */
  weak?: boolean;
}

export interface NameMention {
  start: number;
  end: number;
}

interface Person {
  words: string[];
  weak: boolean;
}

interface Token {
  start: number;
  end: number;
  word: string;
  initial: boolean;
  dotted: boolean;
  capitalised: boolean;
}

const TITLES = new Set('mr mrs ms mx miss dr prof shri smt kum master madam sir'.split(' '));
const HINDI = /[\u0900-\u097f]/;

const isGiven = (w: string) => (GLOBAL_GIVEN.has(w) || GIVEN_NAMES.has(w)) && !NEVER_IN_A_NAME.has(w);
/** Clear enough to stand for a person with no other name beside it. */
const standsAlone = (w: string) =>
  w.length >= (isGiven(w) ? 3 : 4) && !COMMON_WORDS.has(w) && !COMMON_WORD_NAMES.has(w) && !NEVER_IN_A_NAME.has(w) && !isPlaceName(w);

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(LATIN_WORD)) {
    const raw = m[0]
      .replace(/\.$/, '')
      .replace(/['’][sS]?$/, '')
      .replace(/-+$/, '');
    if (!raw) continue;
    const initial = raw.length === 1;
    const dotted = initial && text[m.index + 1] === '.';
    out.push({
      start: m.index,
      end: m.index + raw.length + (dotted ? 1 : 0),
      word: withoutAccents(raw).toLowerCase().replace(/['’-]/g, ''),
      initial,
      dotted,
      capitalised: /^[A-ZÀ-ÖØ-Þ]/.test(raw),
    });
  }
  return out;
}

function toPeople(names: KnownName[]): Person[] {
  const people = new Map<string, Person>();
  for (const { text, weak = false } of names) {
    if (HINDI.test(text)) continue;
    const words = tokenize(text)
      .filter((t) => !t.initial && !TITLES.has(t.word))
      .map((t) => t.word);
    if (words.length === 0 || words.length > 5) continue;
    const key = words.join(' ');
    // Two weak finds of the same name back each other up.
    people.set(key, { words, weak: weak && !people.has(key) });
  }
  const list = [...people.values()];
  // "Ms Whitcombe" backs up "Eleanor Whitcombe".
  const sure = new Set(list.filter((p) => !p.weak).flatMap((p) => p.words));
  return list.map((p) => (p.weak && p.words.some((w) => sure.has(w)) ? { ...p, weak: false } : p));
}

/** What sits between two words of one name: a space, one line break, or a comma. */
const JOIN = /^(?:[ \t]{1,2}|[ \t]*\n[ \t]*|,[ \t]{0,2})$/;
const SPACE = /^[ \t]{1,2}$/;

function mentionsOf(text: string, tokens: Token[], person: Person): NameMention[] {
  const out: NameMention[] = [];
  const words = new Set(person.words);
  for (let i = 0; i < tokens.length; i++) {
    if (!tokens[i].capitalised) continue;
    // The longest run of this person's words and initials from here.
    const left = [...person.words];
    let full = 0;
    let initials = 0;
    let commas = 0;
    let end = i;
    for (let k = i; k < tokens.length; k++) {
      const t = tokens[k];
      if (!t.capitalised) break;
      let comma = false;
      if (k > i) {
        const gap = text.slice(tokens[k - 1].end, t.start);
        // "J.R. Whitaker"
        if (!JOIN.test(gap) && !(gap === '' && tokens[k - 1].dotted)) break;
        comma = gap.startsWith(',');
        if (comma && ++commas > 1) break;
      }
      if (t.initial) {
        // "A" and "I" are words unless they carry a full stop.
        if (!t.dotted && !comma && k > i) break;
        if (!t.dotted && (t.word === 'a' || t.word === 'i')) break;
        const at = left.findIndex((w) => w[0] === t.word);
        if (at < 0) break;
        left.splice(at, 1);
        initials++;
      } else {
        const at = left.indexOf(t.word);
        if (at < 0) break;
        left.splice(at, 1);
        full++;
      }
      end = k + 1;
    }
    if (end === i) continue;
    const run = tokens.slice(i, end);
    const hit = { start: run[0].start, end: run[run.length - 1].end };
    const next = tokens[end];
    const touchesNext = next?.capitalised && !next.initial && SPACE.test(text.slice(hit.end, next.start));
    if (full >= 2 || (full === 1 && initials >= 1 && !person.weak)) {
      out.push(hit);
      i = end - 1;
      continue;
    }
    if (full !== 1 || person.weak) continue;
    const before = tokens[i - 1];
    const touchesBefore = before?.capitalised && SPACE.test(text.slice(before.end, hit.start));
    // "Ms Whitcombe" is known; "Eleanor Whitcombe" and "E. Whitcombe" name the same person.
    if (person.words.length === 1 && touchesBefore && !words.has(before.word)) {
      const initialBefore = before.initial && before.dotted;
      if ((initialBefore || (isGiven(before.word) && !COMMON_WORDS.has(before.word))) && !touchesNext) {
        out.push({ start: before.start, end: hit.end });
        continue;
      }
    }
    if (touchesNext || !standsAlone(run[0].word)) continue;
    // "Contact Eleanor", "Dr Eleanor" are fine; "Port Eleanor" and other names are not.
    if (touchesBefore && !TITLES.has(before.word) && !COMMON_WORDS.has(before.word)) continue;
    out.push(hit);
  }
  return out;
}

function hindiMentions(text: string, names: KnownName[]): NameMention[] {
  const out: NameMention[] = [];
  const seen = new Set<string>();
  for (const { text: name } of names) {
    const words = name.trim().split(/\s+/);
    if (!HINDI.test(name) || words.length < 2 || seen.has(name)) continue;
    seen.add(name);
    const body = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[ \\t]*[ \\t\\n][ \\t]*');
    for (const m of text.matchAll(new RegExp(`(?<![\\u0900-\\u097f])${body}(?![\\u0900-\\u097f])`, 'g'))) out.push({ start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/**
 * Every mention of the known people in this text, longest first where they
 * overlap. The caller leaves out the ones it already has.
 */
export function findNameMentions(text: string, names: KnownName[]): NameMention[] {
  if (names.length === 0) return [];
  const tokens = tokenize(text);
  // A long file can name thousands of people; most are not on this page.
  const present = new Set(tokens.map((t) => t.word));
  const all: NameMention[] = [...hindiMentions(text, names), ...findInOtherScript(text, names)];
  let known = names;
  // A second round: "Ms Whitcombe" gives "Eleanor Whitcombe", which gives "Eleanor".
  for (let round = 0; round < 2; round++) {
    const hits = toPeople(known)
      .filter((p) => p.words.some((w) => present.has(w)))
      .flatMap((p) => mentionsOf(text, tokens, p));
    all.push(...hits);
    known = hits.map((h) => ({ text: text.slice(h.start, h.end) })).filter((n) => !names.some((k) => k.text === n.text));
    if (known.length === 0) break;
  }
  all.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const kept: NameMention[] = [];
  for (const m of all) if (!kept.some((k) => m.start < k.end && k.start < m.end)) kept.push(m);
  return kept.sort((a, b) => a.start - b.start);
}
