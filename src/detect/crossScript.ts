/**
 * Matches a name written in Hindi with the same name in English letters.
 *
 * Indian cards and forms print names twice: "त्रिलोक सिंह" with "Trilok
 * Singh" below it. When one of the two is found, the other is looked for by
 * sound, so a name missing from the lists, or partly misread by the image
 * reader, is still hidden.
 *
 * Both spellings are reduced to their consonants, with the pairs English
 * spelling mixes up (t/th, s/sh, v/w...) made equal: "Trilok" and "त्रिलोक"
 * both become "trlk". Vowels, h and y are left out, as English spellings of
 * Hindi names vary most there.
 */
const HINDI_SOUNDS: Record<string, string> = {
  क: 'k', ख: 'k', ग: 'g', घ: 'g', ङ: 'n', च: 'c', छ: 'c', ज: 'j', झ: 'j', ञ: 'n', ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n',
  त: 't', थ: 't', द: 'd', ध: 'd', न: 'n', प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 's', ष: 's', स: 's',
  'ं': 'n', 'ँ': 'n',
}; // prettier-ignore

/** Doubled sounds count once: "Patta" and "Pata" are the same here. */
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');

export function hindiSounds(word: string): string {
  const letters = word.normalize('NFD').replace(/[डढ]\u093c/g, 'र').replace(/\u093c/g, '');
  // सिंह is written Singh: both become "sn".
  return squeeze([...letters].map((c) => HINDI_SOUNDS[c] ?? '').join('')).replace(/n(?=[mp])/g, 'm');
}

export function latinSounds(word: string): string {
  const w = word
    .toLowerCase()
    .replace(/ngh$/, 'n')
    .replace(/chh?/g, '1')
    .replace(/ph/g, 'f')
    .replace(/x/g, 'ks')
    .replace(/[cq]/g, 'k')
    .replace(/1/g, 'c')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/[^bcdfgjklmnprstv]/g, '');
  return squeeze(w).replace(/n(?=[mp])/g, 'm');
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** Do these two words, given as sounds, sound the same? One slip is allowed in words with four or more consonants. */
function sameSound(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.max(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  return distance(a, b) <= 1;
}

interface Word {
  start: number;
  end: number;
  sounds: string;
  hindi: boolean;
}

function words(text: string): Word[] {
  // A capital I is often read from a picture as a small l ("lqbal").
  return [...text.matchAll(/[A-Zl][A-Za-z'’-]+|[\u0900-\u0963\u0970-\u097f]+/g)]
    .filter((m) => !/[A-Za-z]/.test(text[m.index - 1] ?? ''))
    .map((m) => {
      const hindi = m[0] >= '\u0900';
      return { start: m.index, end: m.index + m[0].length, sounds: hindi ? hindiSounds(m[0]) : latinSounds(m[0]), hindi };
    });
}

/** The names as sounds, worked out once per list: a long file asks about the same names on every page. */
const heard = new WeakMap<readonly { text: string }[], Word[][]>();

function soundsOf(names: readonly { text: string }[]): Word[][] {
  let list = heard.get(names);
  if (!list) {
    list = [...new Set(names.map((n) => n.text))].map(words).filter((parts) => parts.length >= 2 && parts.length <= 5 && parts.every((p) => p.hindi === parts[0].hindi));
    heard.set(names, list);
  }
  return list;
}

/** The same names in the other script. Names of one word are left out: too many words sound alike. */
export function findInOtherScript(text: string, names: readonly { text: string }[]): { start: number; end: number }[] {
  if (!/[\u0900-\u097f]/.test(text)) return [];
  const all = words(text);
  // How many words follow each word in the same script, a space apart.
  const together = all.map(() => 1);
  for (let i = all.length - 2; i >= 0; i--) {
    if (all[i].hindi === all[i + 1].hindi && /^[ \t]{1,2}$/.test(text.slice(all[i].end, all[i + 1].start))) together[i] = together[i + 1] + 1;
  }
  const starts = { hindi: [] as number[], latin: [] as number[] };
  all.forEach((w, i) => together[i] >= 2 && starts[w.hindi ? 'hindi' : 'latin'].push(i));
  const out: { start: number; end: number }[] = [];
  for (const parts of soundsOf(names)) {
    for (const i of starts[parts[0].hindi ? 'latin' : 'hindi']) {
      if (together[i] < parts.length) continue;
      // With three words or more, one may be misread.
      let slips = parts.length >= 3 ? 1 : 0;
      for (let k = 0; k < parts.length && slips >= 0; k++) if (!sameSound(all[i + k].sounds, parts[k].sounds)) slips--;
      if (slips >= 0) out.push({ start: all[i].start, end: all[i + parts.length - 1].end });
    }
  }
  return out;
}
