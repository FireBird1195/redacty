import { BIAS, BUCKETS, MAX_N, SCALE, WEIGHTS_B64 } from './hindiNameWeights';

/**
 * Finds people's names written in Hindi (Devanagari letters).
 *
 * Three ways, strongest first:
 *  - after a label: "नाम: सुनीता शर्मा", "पिता का नाम" with the name below it;
 *  - after a title: "श्री रमेश यादव", "डॉ. कमला मिश्रा";
 *  - anywhere, when a small model says two or more words in a row are a name.
 *
 * The model is a logistic regression over the letters of a word and the two
 * words either side of it, trained by scripts/name-model/train_hindi.py on
 * public news sentences only (Naamapadam, CC0). The words around matter:
 * "गांधी" is a person in "महात्मा गांधी" and a neighbourhood in "गांधी नगर".
 * It ships as 64 KB of numbers, runs here on the device, and learns nothing
 * from what you open.
 *
 * It suggests; the person decides. It will miss some names and take a few
 * other words for one.
 */

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

/** Hindi letters and signs, without the full stop "।" and the digits. */
const LETTERS = '\\u0900-\\u0963\\u0970-\\u097f\\u200c\\u200d';
/** Two spellings of one letter: with the dot as one character, or as two. */
const DOTTED: Record<string, string> = { '\u0958': 'क', '\u0959': 'ख', '\u095a': 'ग', '\u095b': 'ज', '\u095c': 'ड', '\u095d': 'ढ', '\u095e': 'फ', '\u095f': 'य' };

/** One spelling for the common variants: dots under letters, joiners, ँ and ं. Must match fold() in train_hindi.py. */
export function foldHindi(word: string): string {
  return word
    .replace(/[\u0958-\u095f]/g, (c) => DOTTED[c])
    .replace(/[\u093c\u200c\u200d]/g, '')
    .replace(/ँ/g, 'ं')
    .replace(/ाॅ/g, 'ॉ');
}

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

/** FNV-1a, 32 bit, over the characters' codes. */
function bucket(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h >>> 0) % BUCKETS;
}

/** The training script keeps the whole word and its first 31 pieces, shortest first. */
const MAX_PIECES = 31;

/** How likely each word of a line is part of a name, 0 to 1. `null` stands for a number, a mark or a Latin word. */
export function hindiNameScores(words: (string | null)[]): number[] {
  const w = load();
  const at = (i: number) => (i < 0 || i >= words.length ? '' : (words[i] ?? '#'));
  return words.map((word, i) => {
    if (word === null) return 0;
    const s = `^${word}$`;
    let z = w[bucket(`w=${word}`)];
    let pieces = 0;
    for (let n = 1; n <= MAX_N; n++) {
      for (let k = 0; k + n <= s.length && pieces < MAX_PIECES; k++, pieces++) z += w[bucket(s.slice(k, k + n))];
    }
    z += w[bucket(`a=${at(i - 2)}`)] + w[bucket(`b=${at(i - 1)}`)] + w[bucket(`c=${at(i + 1)}`)] + w[bucket(`d=${at(i + 2)}`)];
    return 1 / (1 + Math.exp(-(z * SCALE + BIAS)));
  });
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

const set = (s: string) => new Set(s.split(/\s+/).map(foldHindi));

const TITLES = set('श्री श्रीमती श्रीमान सुश्री कुमारी कु डॉ डॉक्टर डा स्व स्वर्गीय मो पं पंडित प्रो प्री ग्री');

/** Small joining words and verbs: a name never holds one, so a labelled name ends before it. */
const STOP = set(
  `के का की को ने से में पर और व एवं तथा या है हैं था थी थे हूं हो जो कि यह वह इस उस द्वारा हेतु लिए साथ जी महोदय महोदया
   पुत्र पुत्री पत्नी पति पिता माता आत्मज आत्मजा सुपुत्र सुपुत्री भाई बहन निवासी निवासिनी आयु उम्र वर्ष जाति धर्म लिंग पेशा व्यवसाय
   नाम पता जन्म तिथि तारीख दिनांक मोबाइल फोन दूरभाष ईमेल आधार संख्या नंबर क्रमांक क्रम पुरुष महिला स्त्री अन्य ग्राम गांव तहसील जिला पोस्ट थाना
   राज्य पिन मकान हस्ताक्षर मैं मेरा मेरी हम आप अपना अपनी घोषणा प्रमाणित खाता राशि रुपये प्रकार संबंध स्थान कार्यालय उपरोक्त`,
);

/** A word right after a "name" that makes it a place, a firm or a scheme. */
const NOT_PERSON_NEXT = set(
  `नगर रोड मार्ग गली कॉलोनी कालोनी चौक पथ विहार पुरम गंज बाजार पार्क उद्यान मैदान स्टेडियम भवन टावर अपार्टमेंट सोसायटी सोसाइटी सेक्टर वार्ड मोहल्ला ग्राम गांव
   तहसील जिला जिले स्टेशन एयरपोर्ट हवाईअड्डा पुल घाट सेतु नहर बांध मंदिर मस्जिद गुरुद्वारा आश्रम समाधि स्मारक संग्रहालय
   विश्वविद्यालय विद्यालय महाविद्यालय कॉलेज स्कूल इंटर संस्थान अकादमी अस्पताल चिकित्सालय क्लिनिक बैंक योजना पुरस्कार ट्रॉफी कप जयंती फाउंडेशन ट्रस्ट न्यास
   समिति संघ दल पार्टी सरकार आयोग स्टोर स्टोर्स ट्रेडर्स ज्वैलर्स ज्वेलर्स मोटर्स इंडस्ट्रीज एंटरप्राइजेज कंपनी लिमिटेड प्रा दुकान भंडार मिष्ठान ढाबा होटल`,
);

interface Token {
  start: number;
  end: number;
  /** Folded Hindi word, or null for anything else. */
  word: string | null;
}

/** The pieces of one line: Hindi words, and everything between them that isn't a space. */
function tokenize(line: string, offset: number): Token[] {
  const out: Token[] = [];
  for (const m of line.matchAll(new RegExp(`([${LETTERS}]+)|[^\\s${LETTERS}]+`, 'g'))) {
    out.push({ start: offset + m.index, end: offset + m.index + m[0].length, word: m[1] ? foldHindi(m[1]) || null : null });
  }
  return out;
}

const HAS_HINDI = /[\u0904-\u0939]/;

export interface HindiNameHit {
  start: number;
  end: number;
  how: 'label' | 'title' | 'model';
}

// A form's label for a person's name. "बैंक का नाम" (the bank's name) and the
// like are left out by the check on the word before "का नाम".
const PERSON =
  'आवेदक|आवेदिका|आवेदनकर्ता|प्रार्थी|प्रार्थिनी|पिता|माता|मां|माँ|पति|पत्नी|पिता\\s?/\\s?पति|पति\\s?/\\s?पिता|संरक्षक|अभिभावक|निर्वाचक|मतदाता|विद्यार्थी|छात्र|छात्रा|कर्मचारी|खाता\\s?धारक|नामिनी|नॉमिनी|नामित व्यक्ति|नामांकित व्यक्ति|ग्राहक|मरीज|मरीज़|रोगी|धारक|मुखिया|लाभार्थी|किरायेदार|मकान मालिक|विक्रेता|क्रेता|गवाह|वर|वधू|बच्चे|शिशु|मृतक|व्यक्ति|सदस्य|उपभोक्ता|अभ्यर्थी|उम्मीदवार|परीक्षार्थी';
const BOUND = `(?<![${LETTERS}])`;
const NAME_LABEL = new RegExp(
  // "पिता का नाम", "आवेदक/आवेदिका का पूरा नाम", or "नाम" on its own (not "<thing> का नाम").
  `${BOUND}(?:(?:${PERSON})(?:\\s?/\\s?(?:${PERSON}))?\\s+(?:का|की|के)\\s+(?:पूरा\\s+)?नाम|(?<!(?:का|की|के|रा|री)\\s+)(?:पूरा\\s+)?नाम|खाता\\s?धारक|नामिनी|नॉमिनी|मुखिया|संरक्षक|अभिभावक)(?![${LETTERS}])` +
    // Then the same label in English ("/ Name", "(Name)"), a colon or dash, and at most one line break.
    `(?:[ \\t]*[/(|][ \\t]*[A-Za-z][A-Za-z'’ ]{0,24}\\)?)?[ \\t]*[:：.\\-–—]*[ \\t]*\\n?[ \\t]*`,
  'g',
);
/** Labels that need a colon to be one: in a sentence "मुखिया ने" is just a word. */
const NEEDS_COLON = /^(?:खाता\s?धारक|नामिनी|नॉमिनी|मुखिया|संरक्षक|अभिभावक)/;

/** Reads a name from the start of `text.slice(from)`: up to five Hindi words on one line. */
function nameAt(text: string, from: number): { start: number; end: number } | null {
  const lineEnd = /[\n\t]/.exec(text.slice(from));
  const line = text.slice(from, lineEnd ? from + lineEnd.index : from + 200);
  const toks = tokenize(line, from);
  let k = 0;
  // Titles in front stay readable, like "Mr" in English.
  while (k < toks.length && ((toks[k].word !== null && TITLES.has(toks[k].word!)) || (k > 0 && text.slice(toks[k].start, toks[k].end) === '.'))) k++;
  const first = k;
  const dot = (i: number) => i < toks.length && text.slice(toks[i].start, toks[i].end) === '.';
  let count = 0;
  let endAt = first;
  while (k < toks.length && count < 5) {
    const t = toks[k];
    // Words of one name are a space or two apart; a full stop follows an
    // initial ("एस. के. शर्मा") or is a speck the image reader saw.
    if (k > first && !/^ {0,2}$/.test(text.slice(toks[k - 1].end, t.start))) break;
    if (k > first && dot(k)) {
      k++;
      continue;
    }
    if (t.word === null || (STOP.has(t.word) && !(t.word.length <= 2 && dot(k + 1)))) break;
    count++;
    k++;
    endAt = k;
  }
  k = endAt;
  if (k === first || !HAS_HINDI.test(text.slice(toks[first].start, toks[k - 1].end))) return null;
  // Longer than five words is a sentence, not a name.
  if (count === 5 && toks[k]?.word && !STOP.has(toks[k].word!)) return null;
  // One letter alone is a misread mark.
  if (count === 1 && toks[first].word!.length < 2) return null;
  return { start: toks[first].start, end: toks[k - 1].end };
}

/** A word this likely may be part of a name found by the model... */
const MODEL_WORD = 0.3;
/** ...if at least one word of it is this likely... */
const MODEL_SURE = 0.7;
/** ...and the words are, on average, this likely. */
const MODEL_MEAN = 0.5;
/**
 * Two to four words alone on their line are a name or a heading, so less is
 * needed: 0.5% of other short phrases pass, and 94% of names (81% of rare
 * ones, against 46% with the limits above). Measured on Naamapadam's
 * human-checked part and on the names kept out of training.
 */
const LINE = { word: 0.05, sure: 0.5, mean: 0.3 };

function byModel(text: string): HindiNameHit[] {
  const out: HindiNameHit[] = [];
  for (const m of text.matchAll(/[^\n\t]+/g)) {
    if (!HAS_HINDI.test(m[0])) continue;
    const toks = tokenize(m[0], m.index);
    const p = hindiNameScores(toks.map((t) => t.word));
    if (toks.length >= 2 && toks.length <= 4 && toks.every((t) => t.word && t.word.length > 1 && !STOP.has(t.word) && !TITLES.has(t.word) && !NOT_PERSON_NEXT.has(t.word))) {
      if (Math.min(...p) >= LINE.word && Math.max(...p) >= LINE.sure && p.reduce((a, b) => a + b, 0) / p.length >= LINE.mean) {
        out.push({ start: toks[0].start, end: toks[toks.length - 1].end, how: 'model' });
        continue;
      }
    }
    const may = (i: number) => {
      const w = toks[i]?.word;
      return !!w && !STOP.has(w) && !TITLES.has(w) && p[i] >= MODEL_WORD;
    };
    for (let i = 0; i < toks.length; i++) {
      if (!may(i)) continue;
      let j = i + 1;
      while (may(j) && /^ {1,2}$/.test(text.slice(toks[j - 1].end, toks[j].start))) j++;
      const run = p.slice(i, j);
      const title = i > 0 && toks[i - 1].word !== null && TITLES.has(toks[i - 1].word!);
      const next = toks[j]?.word;
      const place = !!next && NOT_PERSON_NEXT.has(next) && /^ {1,2}$/.test(text.slice(toks[j - 1].end, toks[j].start));
      const sure = Math.max(...run) >= MODEL_SURE && run.reduce((a, b) => a + b, 0) / run.length >= MODEL_MEAN;
      if (!place && run.length >= 2 && run.length <= 5 && sure) out.push({ start: toks[i].start, end: toks[j - 1].end, how: title ? 'title' : 'model' });
      i = j - 1;
    }
  }
  return out;
}

function byLabel(text: string): HindiNameHit[] {
  const out: HindiNameHit[] = [];
  for (const m of text.matchAll(NAME_LABEL)) {
    if (NEEDS_COLON.test(m[0]) && !/[:：\-–—]\s*$/.test(m[0])) continue;
    const hit = nameAt(text, m.index + m[0].length);
    if (hit) out.push({ ...hit, how: 'label' });
  }
  return out;
}

// प्री and ग्री are श्री as the image reader misreads it; neither is a word.
const TITLE = new RegExp(`${BOUND}(?:श्रीमती|श्रीमान|[शपग]्री|सुश्री|कुमारी|कु\\.|डॉक्टर|डॉ\\.?|डा\\.|स्व\\.|स्वर्गीय|पंडित|पं\\.|प्रो\\.|मो\\.)[ ]{1,2}(?=[${LETTERS}])`, 'g');

function byTitle(text: string): HindiNameHit[] {
  const out: HindiNameHit[] = [];
  for (const m of text.matchAll(TITLE)) {
    const from = m.index + m[0].length;
    const hit = nameAt(text, from);
    if (!hit) continue;
    const toks = tokenize(text.slice(hit.start, hit.end), hit.start).filter((t) => t.word !== null);
    const p = hindiNameScores([foldHindi(m[0].trim().replace('.', '')), ...toks.map((t) => t.word)]).slice(1);
    // The first word after a title is a name unless the model is sure it isn't
    // ("श्री मंदिर"); the ones after it have to look like one.
    if (p[0] < 0.1 || (toks.length === 1 && NOT_PERSON_NEXT.has(toks[0].word!))) continue;
    let n = 1;
    while (n < toks.length && p[n] >= 0.15 && !NOT_PERSON_NEXT.has(toks[n].word!)) n++;
    if (toks[n] && NOT_PERSON_NEXT.has(toks[n].word!)) continue;
    out.push({ start: hit.start, end: toks[n - 1].end, how: 'title' });
  }
  return out;
}

let last: { text: string; hits: HindiNameHit[] } | null = null;

export function findHindiNames(text: string): HindiNameHit[] {
  // Several rules ask for the same page in a row; work it out once.
  if (last?.text === text) return last.hits;
  const hits: HindiNameHit[] = [];
  if (HAS_HINDI.test(text)) {
    for (const h of [...byLabel(text), ...byTitle(text), ...byModel(text)]) {
      const clash = hits.findIndex((o) => h.start < o.end && o.start < h.end);
      if (clash < 0) hits.push(h);
      // The model saw more of the same name than the title rule did.
      else if (hits[clash].how === 'title' && h.start <= hits[clash].start && h.end > hits[clash].end) hits[clash] = { ...h, how: 'title' };
    }
  }
  last = { text, hits };
  return hits;
}
