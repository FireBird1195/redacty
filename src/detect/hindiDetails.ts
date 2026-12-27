import { isRealPin } from './pincodes';

/**
 * Addresses and labelled numbers written in Hindi. Names are in hindiNames.ts.
 * (Aadhaar, PAN, phone and card numbers need no Hindi: their digits and
 * checksums find them whatever the language of the page. Hindi digits ०-९ are
 * turned into 0-9 before any rule runs; see normalize.ts.)
 */

const LETTERS = '\\u0900-\\u0963\\u0970-\\u097f\\u200c\\u200d';
const BOUND = `(?<![${LETTERS}])`;
const END = `(?![${LETTERS}])`;

/** Words found in Hindi addresses, and the states. */
const PLACE_WORDS = new RegExp(
  `${BOUND}(?:मकान|म\\.\\s?नं|फ्लैट|प्लॉट|भवन|गली|नगर|रोड|मार्ग|पथ|कॉलोनी|कालोनी|मोहल्ला|मुहल्ला|वार्ड|सेक्टर|चौक|विहार|ग्राम|गांव|गाँव|पोस्ट|डाकघर|थाना|तहसील|तालुका|जिला|जिल्हा|ज़िला|ब्लॉक|ब्लाक|पिन|पिनकोड|निकट|समीप|के पास|के पीछे|के सामने|टोला|पुरवा|` +
    `उत्तर प्रदेश|मध्य प्रदेश|राजस्थान|बिहार|झारखंड|झारखण्ड|हरियाणा|पंजाब|दिल्ली|नई दिल्ली|उत्तराखंड|उत्तराखण्ड|हिमाचल प्रदेश|छत्तीसगढ़|गुजरात|महाराष्ट्र|पश्चिम बंगाल|ओडिशा|असम|कर्नाटक|तेलंगाना|आंध्र प्रदेश|तमिलनाडु|केरल|गोवा|प्रदेश)${END}`,
);
const HINDI = /[\u0904-\u0939]/;
const PIN = /(?<![\d.,/-])[1-9]\d{2} ?\d{3}(?![\d/]|[.,-]\d)/g;

const ADDRESS_LABEL = new RegExp(
  `${BOUND}(?:(?:स्थायी|स्थाई|वर्तमान|पत्राचार का|पत्र व्यवहार का|निवास का|घर का|पूरा|डाक का|आवासीय)\\s+)?पता${END}(?:[ \\t]*[/(|][ \\t]*[A-Za-z][A-Za-z ]{0,24}\\)?)?[ \\t]*[:：.\\-–—]*[ \\t]*\\n?[ \\t]*`,
  'g',
);
const RESIDENT = new RegExp(`${BOUND}(?:निवासी|निवासिनी|नि\\.|रहने वाले|रहने वाली|साकिन)${END}[ \\t]*[:\\-–—]*[ \\t]*`, 'g');
/** How far an address may run on after its label to reach its PIN code. */
const REACH = 220;

export interface HindiAddressHit {
  start: number;
  end: number;
  how: 'label' | 'pin';
}

const trimmed = (text: string, start: number, end: number): [number, number] => {
  while (start < end && /[\s,;:.।-]/.test(text[start])) start++;
  while (end > start && /[\s,;:।-]/.test(text[end - 1])) end--;
  return [start, end];
};

/** Where an address that starts at `from` ends: at its PIN code if it has one, otherwise with its line. */
function addressEnd(text: string, from: number): { end: number; pin: boolean } {
  let reach = text.slice(from, from + REACH);
  // Another label, a blank line or a column break ends it.
  const stop = /\t|\n\s*\n|\n[^\n:]{1,40}:|।/.exec(reach);
  if (stop) reach = reach.slice(0, stop.index);
  for (const m of reach.matchAll(PIN)) if (isRealPin(m[0])) return { end: from + m.index + m[0].length, pin: true };
  const line = reach.indexOf('\n');
  return { end: from + (line < 0 ? reach.length : line), pin: false };
}

let last: { text: string; hits: HindiAddressHit[] } | null = null;

export function findHindiAddresses(text: string): HindiAddressHit[] {
  if (last?.text === text) return last.hits;
  const hits: HindiAddressHit[] = [];
  last = { text, hits };
  if (!HINDI.test(text)) return hits;
  const add = (from: number, to: number, how: HindiAddressHit['how']) => {
    const [start, end] = trimmed(text, from, to);
    if (end - start >= 6 && !hits.some((h) => start < h.end && h.start < end)) hits.push({ start, end, how });
  };

  // "पता: मकान 12, गांधी नगर, जयपुर 302015"
  for (const m of text.matchAll(ADDRESS_LABEL)) {
    let from = m.index + m[0].length;
    // The English column's label can come right after the Hindi one.
    from += /^(?:Address|ADDRESS)[ \t]*:?[ \t]*\n?/.exec(text.slice(from))?.[0].length ?? 0;
    const { end, pin } = addressEnd(text, from);
    const value = text.slice(from, end);
    // In a sentence "पता" also means "to know" ("पता चला कि"): it takes a colon, or a value that reads like an address.
    const lineStart = !text.slice(0, m.index).trim() || /[\n\t][ ]*$/.test(text.slice(0, m.index));
    const label = /[:：\n][ \t]*$/.test(m[0]);
    if (HINDI.test(value) && (pin || ((label || lineStart) && PLACE_WORDS.test(value)) || (label && /\d|,/.test(value)))) add(from, end, 'label');
  }

  // "... निवासी ग्राम रामपुर, तहसील सदर, जिला ..."
  for (const m of text.matchAll(RESIDENT)) {
    const from = m.index + m[0].length;
    let { end, pin } = addressEnd(text, from);
    if (!pin) {
      // No PIN code: it ends where the sentence goes on.
      const on = new RegExp(`,?\\s+(?:ने|का|की|को|से|है|हैं|इस|उस|यह|जो|आयु|उम्र|मोबाइल|आधार|द्वारा)${END}`).exec(text.slice(from, end));
      if (on) end = from + on.index;
    }
    const value = text.slice(from, end);
    if (HINDI.test(value) && PLACE_WORDS.test(value)) add(from, end, 'label');
  }

  // No label: a line of Hindi with a real PIN code and address words, and the address lines above it.
  for (const m of text.matchAll(PIN)) {
    if (!isRealPin(m[0])) continue;
    const pinEnd = m.index + m[0].length;
    if (hits.some((h) => h.start <= m.index && pinEnd <= h.end)) continue;
    const segStart = Math.max(text.lastIndexOf('\n', m.index - 1), text.lastIndexOf('\t', m.index - 1)) + 1;
    const colon = Math.max(text.lastIndexOf(':', m.index - 1), text.lastIndexOf('।', m.index - 1)) + 1;
    const start = Math.max(segStart, colon);
    const own = text.slice(start, m.index);
    if (!HINDI.test(own) && own.trim()) continue;
    // Lines above. On a two-column card every other line is the English copy: step over those.
    const above: [number, number][] = [];
    let at = segStart;
    for (let n = 0; n < 8 && at > 0 && colon <= segStart && above.length < 4; n++) {
      let end = at - 1;
      const s = Math.max(text.lastIndexOf('\n', end - 1), text.lastIndexOf('\t', end - 1)) + 1;
      let seg = text.slice(s, end);
      at = s;
      // Only the Hindi part, when the English column was read into the same line.
      const both = /^(.*[\u0900-\u097f][,.]?)\s*[A-Z][^\u0900-\u097f]{7,}$/.exec(seg);
      if (both) {
        seg = both[1];
        end = s + seg.length;
      }
      if (!HINDI.test(seg)) {
        if (/[A-Za-z]{3}/.test(seg) && !/:/.test(seg)) continue;
        break;
      }
      if (/[:।]/.test(seg) || !(PLACE_WORDS.test(seg) || (/\d/.test(seg) && /,/.test(seg)) || /,\s*$/.test(seg))) break;
      above.unshift([s, end]);
    }
    const all = [...above.map(([a, b]) => text.slice(a, b)), own].join('\n');
    if (!HINDI.test(all) || !PLACE_WORDS.test(all)) continue;
    for (const [a, b] of above) add(a, b, 'pin');
    add(start, pinEnd, 'pin');
  }
  return hits;
}

/** "<Hindi label> [: / English label] <value>", value on the same line or the next. Only the value is boxed. */
export function hindiLabelled(labels: string, value: string): RegExp {
  return new RegExp(
    `${BOUND}(?:${labels})${END}\\.?(?:[ \\t]*[/(|][ \\t]*[A-Za-z][A-Za-z. ]{0,24}\\)?)?[ \\t]*[:：.#\\-–—]*[ \\t]*\\n?[ \\t]*(${value})(?![A-Za-z0-9])`,
    'gd',
  );
}

const NO = '(?:संख्या|सं\\.?|नंबर|नम्बर|नं\\.?|क्रमांक|क्रम|क्र\\.?|आईडी|आई\\.?डी\\.?)';

/** Account, registration and application numbers. */
export const HINDI_ACCOUNT_LABELS = [
  `(?:बैंक\\s+)?खाता\\s+${NO}`,
  `(?:नामांकन|पंजीकरण|पंजीयन|आवेदन|ग्राहक|उपभोक्ता|सदस्य|सदस्यता|पॉलिसी|कर्मचारी|राशन कार्ड|परिवार|समग्र|समग्र परिवार|प्रमाण पत्र|प्रमाणपत्र|रोल|मीटर|कनेक्शन|पासबुक|पेंशन|लाइसेंस)\\s+${NO}`,
  'अनुक्रमांक',
].join('|');

export const HINDI_PHONE_LABELS = `(?:मोबाइल|मोबाईल|फोन|फ़ोन|दूरभाष|संपर्क|सम्पर्क|व्हाट्सएप)(?:\\s+${NO})?`;
