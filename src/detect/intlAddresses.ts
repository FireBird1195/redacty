/**
 * Finds US and UK postal addresses with no "Address" label, by the part
 * that only addresses have: a US state and ZIP code ("Austin, TX 78701") or
 * a UK postcode ("London NW1 6XE"). From there it takes in what comes
 * before, comma by comma and line by line, while it still reads like an
 * address: a house number and street ("1428 Elm Street"), a unit ("Apt 4B",
 * "Flat 3"), a PO box.
 *
 *   1428 Elm Street, Apt 4B
 *   Springfield, IL 62704
 *
 *   ... has rented Flat 4, 132 Baker Street, Edinburgh EH1 1YZ from us ...
 *
 * Indian addresses are found by their PIN code instead (addresses.ts).
 */

export interface IntlAddressHit {
  start: number;
  end: number;
}

const STATES =
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP';
// "Springfield, IL 62704", "Salt Lake City, UT 84130-0555", "New York NY 10001".
const US_TAIL = new RegExp(`(?<![A-Za-z])([A-Z][A-Za-z.'’-]*(?:[ \\t][A-Z][A-Za-z.'’-]*){0,3}),?[ \\t]+(?:${STATES.split(' ').join('|')})[ \\t]+\\d{5}(?:-\\d{4})?(?![\\d-])`, 'g');
// UK postcode, with the town before it if there is one: "London NW1 6XE", "M1 4BT".
const UK_TAIL = /(?<![A-Za-z0-9])(?:([A-Z][A-Za-z'’-]*(?:[ \t][A-Z][A-Za-z'’-]*){0,2}),?(?:[ \t]+|[ \t]*\n[ \t]*))?((?:GIR ?0AA)|[A-PR-UWYZ][A-HK-Y]?\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2})(?![A-Za-z0-9])/g;

const STREET_SUFFIX =
  'Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Way|Terrace|Ter|Circle|Cir|Parkway|Pkwy|Highway|Hwy|Square|Sq|Trail|Trl|Crescent|Cres|Close|Gardens|Grove|Row|Mews|Walk|Alley|Pike|Loop|Plaza|Expressway|Turnpike|Broadway|Kingsway';
const STREET = new RegExp(`(?<![A-Za-z])(?:${STREET_SUFFIX})\\.?(?![A-Za-z])`);
// Where an address part starts: a house number, a unit, a PO box.
const PART_START = /(?<![A-Za-z0-9])(?:\d{1,3}(?:st|nd|rd|th)[ \t]+(?:Floor|Fl)\b|\d{1,6}[A-Za-z]?(?:[-/]\d+[A-Za-z]?)?[ \t]+(?=[A-Z0-9#])|(?:Flat|Apt|Apartment|Unit|Suite|Ste|Floor|Fl|House|Room|Rm|Building|Bldg)\.?[ \t]*#?[A-Za-z0-9]|#[ \t]?\d|P\.?[ \t]?O\.?[ \t]+Box|PO[ \t]+Box|Post[ \t]+Office[ \t]+Box)/;

/** The start of the address part of one comma-separated piece, or -1 if it isn't one. */
function partStart(seg: string): number {
  const re = new RegExp(PART_START.source, 'g');
  for (const m of seg.matchAll(re)) {
    const rest = seg.slice(m.index);
    // The address part runs to the end of the piece without a bracket or a sentence break.
    if (rest.length > 60 || /[()]|[.;!?]\s/.test(rest.replace(/\b(?:St|Ave|Rd|Dr|Blvd|Apt|No|Ste|Fl|[NSEW]|P\.?\s?O)\.\s/g, ''))) continue;
    // A house number must lead to a street ("1428 Elm Street"), or be a unit or box.
    if (/^\d/.test(rest) && !STREET.test(rest) && !/^\d+[A-Za-z]?[ \t]+[A-Z][a-z]+$/.test(rest.trim())) continue;
    return m.index;
  }
  return -1;
}

/** True when a whole line reads like a street line ("1428 Elm Street, Apt 4B"). */
function streetLine(line: string): boolean {
  const t = line.trim();
  if (t.length < 4 || t.length > 70 || /[:@]/.test(t)) return false;
  return partStart(t) === 0;
}

let last: { text: string; hits: IntlAddressHit[] } | null = null;

/**
 * Running text wrapped in the middle of an address ("... of 18 Larkspur\n
 * Close, Bristol BS6 5QT"): a long line that doesn't end a sentence carries on
 * below, so its line break is read as a space. Positions stay the same.
 */
function unwrapped(text: string): string {
  return text.replace(/(?<=[^\n\t]{45}[^\n.:;!?])\n(?=[A-Z0-9])/g, ' ');
}

export function findIntlAddresses(text: string): IntlAddressHit[] {
  if (last?.text === text) return last.hits;
  const joined = unwrapped(text);
  const hits = joined === text ? find(text) : longestOf([...find(text), ...find(joined)]);
  last = { text, hits };
  return hits;
}

/** Overlapping hits (a UK and a US reading of the same text) become one. */
function longestOf(hits: IntlAddressHit[]): IntlAddressHit[] {
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: IntlAddressHit[] = [];
  for (const h of hits) {
    const prev = out[out.length - 1];
    if (prev && h.start < prev.end) {
      if (h.end > prev.end) prev.end = h.end;
      continue;
    }
    out.push({ ...h });
  }
  return out;
}

function find(text: string): IntlAddressHit[] {
  const hits: IntlAddressHit[] = [];
  const tails: { start: number; end: number; town: number }[] = [];
  for (const m of text.matchAll(US_TAIL)) tails.push({ start: m.index, end: m.index + m[0].length, town: m.index });
  for (const m of text.matchAll(UK_TAIL)) {
    // A postcode alone ("M1 4BT") is too short to trust without a town or a
    // street before it. A word on the line above may be a town or a heading,
    // so it needs a street too.
    tails.push({ start: m.index, end: m.index + m[0].length, town: m[1] && !m[0].includes('\n') ? m.index : -1 });
  }
  for (const tail of tails) {
    const lineStart = text.lastIndexOf('\n', tail.start - 1) + 1;
    // Walk back over comma-separated pieces on the same line.
    let start = tail.start;
    let pieces = 0;
    let cursor = tail.start;
    for (let n = 0; n < 4; n++) {
      const before = text.slice(lineStart, cursor);
      const comma = before.replace(/[ \t]+$/, '').endsWith(',') ? before.replace(/[ \t]+$/, '').length - 1 : -1;
      if (comma < 0) {
        // No comma: the piece right before the town on the same line ("... at 2574 Lakeview Drive Portland").
        break;
      }
      const segStartRel = Math.max(before.lastIndexOf(',', comma - 1) + 1, before.lastIndexOf('\t', comma - 1) + 1, before.lastIndexOf(':', comma - 1) + 1, before.lastIndexOf('(', comma - 1) + 1);
      const seg = before.slice(segStartRel, comma);
      const ps = partStart(seg);
      if (ps < 0) {
        // A town or county between the street and the postcode ("456 Park Lane, London, NW1 4JA"):
        // step over it, but only keep it if a street comes before it.
        if (/^[ \t]*[A-Z][A-Za-z'’.-]*(?:[ \t][A-Z][A-Za-z'’.-]*){0,2}[ \t]*$/.test(seg) && n < 3) {
          cursor = lineStart + segStartRel;
          continue;
        }
        break;
      }
      start = lineStart + segStartRel + ps;
      while (/\s/.test(text[start])) start++;
      pieces++;
      cursor = lineStart + segStartRel;
      // Prose before the address part ("has rented Flat 4"): the address starts here.
      if (seg.slice(0, ps).trim()) break;
    }
    // Lines above, when this address starts its line: "1428 Elm Street\nSpringfield, IL 62704".
    let lines = 0;
    if (text.slice(lineStart, start).trim() === '') {
      let ls = lineStart;
      while (lines < 2 && ls > 0) {
        const prevStart = text.lastIndexOf('\n', ls - 2) + 1;
        const line = text.slice(prevStart, ls - 1);
        if (line.includes('\t') || !streetLine(line)) break;
        start = prevStart + (line.length - line.trimStart().length);
        ls = prevStart;
        lines++;
      }
    }
    // A UK postcode with nothing before it that reads like an address is not enough.
    if (tail.town < 0 && pieces === 0 && lines === 0) continue;
    // A US "Town, ST 12345" alone (a company's city line, a letterhead) still
    // names where someone is; it is kept, but only when its town is real words.
    hits.push({ start, end: tail.end });
  }
  return longestOf(hits);
}

// "1428 Elm Street", "350 Bay Street, Suite 600, Toronto", "99126 W 42nd St., Apt. 272".
const STREET_LINE = new RegExp(
  `(?<![A-Za-z0-9#/.-])(?:(?:Flat|Apt|Unit|Suite)\\.?[ \\t]?[A-Za-z0-9-]+,?[ \\t])?\\d{1,6}[A-Z]?(?:[-/]\\d+[A-Z]?)?[ \\t](?:[NSEW]\\.?[ \\t]|(?:North|South|East|West)[ \\t])?(?:[A-Z][a-z'’]+|\\d{1,3}(?:st|nd|rd|th))(?:[ \\t][A-Z][a-z'’]+){0,2}[ \\t](?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Parkway|Pkwy|Highway|Hwy|Square|Crescent|Close|Circle)(?![A-Za-z])\\.?(?:,?[ \\t](?:Apt|Apartment|Suite|Ste|Unit|Floor|Fl|Room|#)\\.?[ \\t]?#?[A-Za-z0-9-]+)?(?:,[ \\t][A-Z][a-z]+(?:[ \\t][A-Z][a-z]+){0,2}(?![A-Za-z]))?`,
  'g',
);

/**
 * A house number and street with no ZIP code or postcode after it: "1428 Elm
 * Street", "350 Bay Street, Suite 600, Toronto". The street word (Street,
 * Avenue, Road...) after a number and a capitalised name is what makes it
 * an address. A town after a comma is taken in.
 */
export function findStreetAddresses(text: string): IntlAddressHit[] {
  const joined = unwrapped(text);
  const hits = [...new Set([text, joined])].flatMap((t) => [...t.matchAll(STREET_LINE)].map((m) => ({ start: m.index, end: m.index + m[0].length })));
  return longestOf(hits);
}
