import { BIAS, BUCKETS, MAX_N, MIN_N, SCALE, THRESHOLD, WEIGHTS_B64 } from './nameModelWeights';

/**
 * The tiny name model: how much does one word look like an Indian name?
 *
 * A logistic regression over the word's 2-5 letter pieces (with ^ and $
 * marking its start and end), trained by scripts/name-model/train.py on
 * public name, word and place lists only. About 32 KB of weights, shipped
 * with the site; it runs here, on the device, and learns nothing from what
 * you open.
 *
 * It only ever sees one word at a time and is wrong often enough (roughly
 * half of unseen names pass, and about 1 in 20 non-names do), so it is never
 * used alone: see indianNames.ts for how it backs up the name list.
 */
let weights: Int8Array | null = null;

function load(): Int8Array {
  if (!weights) {
    const bin = atob(WEIGHTS_B64);
    const w = new Int8Array(bin.length);
    for (let i = 0; i < bin.length; i++) w[i] = (bin.charCodeAt(i) << 24) >> 24;
    weights = w;
  }
  return weights;
}

/** FNV-1a, 32 bit, over the piece's bytes (letters a-z, ^ and $ only, so one byte each). */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 0 to 1. Words that aren't plain letters a-z (after lower-casing) score 0. */
export function nameScore(word: string): number {
  const w = word.toLowerCase();
  if (!/^[a-z]{2,20}$/.test(w)) return 0;
  const weightsArr = load();
  const s = `^${w}$`;
  let z = 0;
  for (let n = MIN_N; n <= MAX_N; n++) {
    for (let i = 0; i + n <= s.length; i++) z += weightsArr[fnv1a(s.slice(i, i + n)) % BUCKETS];
  }
  z = z * SCALE + BIAS;
  return 1 / (1 + Math.exp(-z));
}

export function looksLikeName(word: string, threshold = THRESHOLD): boolean {
  return nameScore(word) >= threshold;
}
