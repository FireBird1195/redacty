import { isRealPin, placeForPin } from './pincodes';

/**
 * Finds postal addresses that have no "Address" label, by their PIN code.
 *
 * A six-digit number counts only if India Post lists it as a PIN code, and
 * only if the words around it read like an address: its own town, district
 * or state ("Pune 411038"), or address words like Flat, Road or Nagar. The
 * lines above it are taken in too while they still look like address lines,
 * so a whole block is caught:
 *
 *   Flat 12, Sai Residency,
 *   Lane 4, Kothrud,
 *   Pune, Maharashtra 411038
 *
 * A name line above ("Rohan Mehta"), a heading or a label ("Date:") ends the
 * block.
 */

export interface AddressHit {
  start: number;
  end: number;
  /** The town, district or state written next to the PIN code that belongs to it, if any. */
  place: string | null;
}

// Six digits ("411038" or "411 038"), not inside a longer number, an amount
// ("4,11,038", "411038.50"), a phone number ("020 411038") or a code
// ("AB411038"). "Pune-411038" is fine.
const PIN = /(?<![\w.,/:#₹$@])(?<!\d[ -])[1-9]\d{2} ?\d{3}(?![\w@%]|[.,/-]\d|\/-| ?\d)/g;

// A label right before the number says it is something else.
const NOT_PIN_LABEL =
  /(?:\b(?:no|num|number|id|ref|reference|order|invoice|inv|txn|transaction|a\/c|acc|acct|account|amount|amt|rs|inr|qty|otp|cheque|chq|utr|folio|policy|emp|roll|reg|registration|bill|receipt|ticket|pnr|awb|tracking|serial|sr|code|year|page|ph|tel|phone|mobile|mob|fax)\.?|[#₹$])\s*[:.#-]?\s*$/i;
const PIN_LABEL = /\b(?:pin|pincode|postal|zip)\s*(?:code)?\s*(?:no\.?)?\s*[:.#-]?\s*$/i;

// Words that show up in Indian addresses, capitalised as addresses write
// them ("MG Road", "Shanti Nagar", "FLAT 12"); in lowercase they are as
// likely to be ordinary words ("the road", "behind").
const ADDRESS_WORD_LIST =
  'Flat Flats House Plot Door Floor Flr Block Blk Bldg Building Apartment Apartments Apt Apts Society Soc Tower Wing Road Rd Street Lane Marg Path Nagar Colony Sector Phase Layout Enclave Vihar Extension Extn Cross Chowk Peth Wadi Gali Mohalla Village Vill Post Taluka Tal Tehsil District Dist Near Opp Opposite Behind Landmark Residency Heights Garden Gardens Bazar Bazaar Cantt Mandal Nivas Niwas Bhavan Bhawan Sadan Kunj CHS CGHS Township'.split(' ');
const ADDRESS_WORDS = new RegExp(`\\b(?:${ADDRESS_WORD_LIST.map((w) => `${w}|${w.toUpperCase()}`).join('|')}|H\\.? ?No|P\\.? ?O)\\b\\.?`);

const HOUSE_NUMBER = /\b(?:flat|plot|house|h\.? ?no|door|shop|room|no)\.?\s*(?:no\.?\s*)?[A-Z]?-?\d|(?:^|[\s,#])[A-Z]?-?\d+[A-Z]?\s*[,/-]/im;

// Lines that start something else: a greeting, a heading, a label.
const NOT_ADDRESS_START = /^\s*(?:to|dear|from|sub|subject|re|ref|date|dated|regards|sincerely|yours|thanks|attn|kind attention)\b/i;
// Labels after which an address follows on the same line.
const ADDRESS_LABEL =
  /^\s*(?:(?:residential|permanent|present|correspondence|current|mailing|billing|shipping|delivery|home|office|registered|communication)\s+)?(?:address|addr|ship to|bill to|deliver to|delivered to|residence|r\/o|पता)\b[^:\n]{0,20}:\s*/i;

const MAX_LINES_ABOVE = 4;

const HINDI = /[\u0904-\u0939]/;
/**
 * The English end of a line that starts in Hindi: on an Aadhaar card's back
 * the address is printed twice, side by side, and the two columns are often
 * read as one line.
 */
const ENGLISH_TAIL = /(?:^|[\s,])([A-Z][^\u0900-\u097f]{7,})$/;
// Longer than this before the PIN code, the line is running text: only its
// last clause is taken.
const LONG_LINE = 110;

/** Column `k` (tab-separated) of one line, as [start, end] in `text`. */
function column(text: string, lineStart: number, lineEnd: number, k: number): [number, number] | null {
  let s = lineStart;
  for (let i = 0; i < k; i++) {
    const tab = text.indexOf('\t', s);
    if (tab < 0 || tab >= lineEnd) return null;
    s = tab + 1;
  }
  const tab = text.indexOf('\t', s);
  return [s, tab >= 0 && tab < lineEnd ? tab : lineEnd];
}

/** Where the address part of the PIN code's own line starts. */
function startOnPinLine(text: string, segStart: number, pinStart: number): number {
  let s = segStart;
  const before = text.slice(segStart, pinStart);
  // After the last label ("Address:", "Ship to:"), but a PIN label stays in.
  const colon = before.replace(PIN_LABEL, (m) => ' '.repeat(m.length)).lastIndexOf(':');
  if (colon >= 0) s = segStart + colon + 1;
  // After an email or a long number on the same line.
  const other = [...text.slice(s, pinStart).matchAll(/\S*@\S*|\d{7,}/g)].pop();
  if (other) s += other.index + other[0].length;
  // "Deliver at 45/2, …", "shipped to Flat 9, …": the address starts at the house number.
  const lead = [...text.slice(s, pinStart).matchAll(/\b(?:at|to)\s+(?=(?:#|no\.?\s*|flat\s+|plot\s+|house\s+)?\d)/gi)].pop();
  if (lead) s += lead.index + lead[0].length;
  if (pinStart - s > LONG_LINE) {
    // Running text: only the last clause ("…, residing at 12 MG Road, Pune 411001").
    const clause = [...text.slice(s, pinStart).matchAll(/[.;!?]\s+|\b(?:at|in|to|of|from)\s+/g)].pop();
    s = clause ? s + clause.index + clause[0].length : pinStart - LONG_LINE;
  }
  while (s < pinStart && /[\s,;:.-]/.test(text[s])) s++;
  return s;
}

/** True if this piece of a line above reads like part of an address. */
function looksLikeAddressLine(seg: string, pin: string): boolean {
  const t = seg.trim();
  if (t.length < 3 || t.length > 90) return false;
  if (/@|\d{7,}|:/.test(t) || NOT_ADDRESS_START.test(t)) return false;
  return (
    ADDRESS_WORDS.test(t) ||
    // A house number first: "12, Lake View", "#45/2 MG Road", "No. 7 …"
    /^(?:#|no\.?\s*)?\d+[A-Za-z]?\s*(?:[,/-]|\s+[A-Za-z])/i.test(t) ||
    placeForPin(pin, t) !== null ||
    // "B-204, Shanti Kunj," — a number and a comma
    (/\d/.test(t) && /,/.test(t))
  );
}

let last: { text: string; hits: AddressHit[] } | null = null;

export function findAddresses(text: string): AddressHit[] {
  // Two rules ask for the same page in a row; work it out once.
  if (last?.text === text) return last.hits;
  const hits: AddressHit[] = [];
  last = { text, hits };
  for (const m of text.matchAll(PIN)) {
    const pin = m[0];
    const pinStart = m.index;
    const pinEnd = pinStart + pin.length;
    const lineStart = text.lastIndexOf('\n', pinStart - 1) + 1;
    const before = text.slice(lineStart, pinStart);
    if (NOT_PIN_LABEL.test(before) && !PIN_LABEL.test(before)) continue;
    if (!isRealPin(pin)) continue;

    const segStart = Math.max(lineStart, text.lastIndexOf('\t', pinStart - 1) + 1);
    const col = (before.match(/\t/g) ?? []).length;
    const start = startOnPinLine(text, segStart, pinStart);
    const ranges: [number, number][] = [[start, pinEnd]];

    // Lines above, in the same column, while they read like an address.
    const labelled = ADDRESS_LABEL.exec(text.slice(segStart, pinStart));
    let lineAbove = lineStart;
    let skipped = 0;
    for (let n = 0; n < MAX_LINES_ABOVE && !labelled && lineAbove > 0 && pinStart - start <= LONG_LINE; n++) {
      const end = lineAbove - 1;
      const s = text.lastIndexOf('\n', end - 1) + 1;
      const c = column(text, s, end, col);
      if (!c) break;
      // The Hindi and English columns of one line, with a gap between them.
      const lastTab = text.lastIndexOf('\t', end - 1);
      if (HINDI.test(text.slice(c[0], c[1])) && lastTab >= c[1] && !HINDI.test(text.slice(lastTab, end))) [c[0], c[1]] = [lastTab + 1, end];
      if (HINDI.test(text.slice(c[0], c[1]))) {
        // The Hindi column: keep only the English part beside it, or step over the line.
        const tail = ENGLISH_TAIL.exec(text.slice(c[0], c[1]));
        if (!tail) {
          if (++skipped > MAX_LINES_ABOVE || text.slice(c[0], c[1]).includes(':')) break;
          lineAbove = s;
          n--;
          continue;
        }
        c[0] = c[1] - tail[1].length;
      }
      const seg = text.slice(c[0], c[1]);
      const label = ADDRESS_LABEL.exec(seg);
      const body = label ? seg.slice(label[0].length) : seg;
      if (!looksLikeAddressLine(body, pin)) break;
      let a = c[0] + (label ? label[0].length : 0);
      while (a < c[1] && /\s/.test(text[a])) a++;
      ranges.unshift([a, c[1]]);
      lineAbove = s;
      if (label) break;
    }

    // The words around the PIN code must read like an address.
    const context = ranges.map(([a, b]) => text.slice(a, b)).join('\n');
    const words = context.slice(0, context.length - pin.length);
    const place = placeForPin(pin, words);
    // Without its town, it takes address words and an address's shape: a
    // house number ("Flat 12", "45/2,") and a comma.
    if (!place && !(ADDRESS_WORDS.test(words) && HOUSE_NUMBER.test(words) && words.includes(','))) continue;

    // One range when the block is one piece of text; one per line when other
    // columns sit between its lines, so they aren't covered too.
    const between = text.slice(ranges[0][0], pinEnd);
    if (!between.includes('\t') && !skipped) hits.push({ start: ranges[0][0], end: pinEnd, place });
    else for (const [a, b] of ranges) if (text.slice(a, b).trim()) hits.push({ start: a, end: b, place });
  }
  return hits;
}
