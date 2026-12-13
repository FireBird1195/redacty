/**
 * The detection rules: one regular expression per kind of private detail
 * (PAN, Aadhaar, cards, IBAN, UPI, phones, labelled names and dates...),
 * each with a validator that says how sure we are (checksum passed, format
 * only, or no). Order matters: more specific rules come first, so a demat
 * account isn't reported as a card number.
 *
 * Rules run on normalised page text (normalize.ts); match.ts turns each hit
 * back into a box on the page.
 */
import type { DetectionCategory, ValidationLevel } from '../types/detection';
import { findAddresses } from './addresses';
import { findIndianNames } from './indianNames';
import { isRealPin } from './pincodes';
import { aadhaarValid, gstinValid, hasDigits, ibanValid, luhnValid, PAN_HOLDER_TYPES } from './validators';

/**
 * OCR confuses letters and digits that look alike. Where the format says a
 * position must be a digit (or a letter), we read the look-alike as such.
 */
const AS_DIGIT: Record<string, string> = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', i: '1', '|': '1', L: '1', Z: '2', z: '2', S: '5', s: '5', B: '8', G: '6', b: '6', T: '7', g: '9', q: '9' };
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G', '7': 'T', '4': 'A', '|': 'I' };
const toDigit = (c: string) => AS_DIGIT[c] ?? c;
const toLetter = (c: string) => (AS_LETTER[c] ?? c).toUpperCase();

/** Reads a 10-character OCR token as a PAN, fixing look-alikes by position. */
export function ocrPan(token: string): string | null {
  const t = token.replace(/\s/g, '');
  if (t.length !== 10) return null;
  // At least one real digit where the digits go, so a word like DISABILITY
  // (I, L, I, T read as 1117) is never taken for a PAN.
  if (!/\d/.test(t.slice(5, 9))) return null;
  const fixed = [...t].map((c, i) => (i >= 5 && i <= 8 ? toDigit(c) : toLetter(c))).join('');
  return new RegExp(`^[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z]\\d{4}[A-Z]$`).test(fixed) ? fixed : null;
}

/** Reads a 12-digit OCR token as an Aadhaar number, fixing look-alikes. */
export function ocrAadhaar(token: string): string | null {
  const raw = token.replace(/[\s-]/g, '');
  // Mostly real digits: look-alike letters fix a few misreads, not a whole word.
  if ((raw.match(/\d/g) ?? []).length < 8) return null;
  const fixed = [...raw].map(toDigit).join('');
  return /^\d{12}$/.test(fixed) && aadhaarValid(fixed) ? fixed : null;
}

/** Values that a more specific rule (PAN, GSTIN, Aadhaar) should claim, even when they follow an "Account" label. */
function isSpecificId(m: string): boolean {
  const t = m.replace(/\s/g, '');
  return new RegExp(`^[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z]\\d{4}[A-Z]$`).test(t) || gstinValid(t) || (/^\d{12}$/.test(t) && aadhaarValid(t));
}

/**
 * Detection rules: deterministic patterns plus validation, run locally.
 *
 * Regex in one line: a pattern language for text. \d is a digit, [A-Z] an
 * uppercase letter, {4} "exactly four", ? "optional", (?<!\d) "not preceded
 * by a digit". We use those lookarounds so a 12-digit Aadhaar isn't found
 * inside a longer number, for example.
 *
 * Priority decides overlaps: a 16-digit card number also contains things that
 * look like phone numbers, so card wins and the phone match is dropped.
 */
export interface Rule {
  category: DetectionCategory;
  pattern: RegExp;
  /** Returns the evidence level, or null to reject the match. */
  validate: (match: string) => ValidationLevel | null;
  priority: number;
  /**
   * For context rules: which capture group is the sensitive value. The rest of
   * the match is the label ("Date of Birth:") that must NOT be redacted.
   */
  group?: number;
  /** Only for text read by OCR, where letters are often misread (O/0, S/5, I/1). */
  ocrOnly?: boolean;
  /** Short evidence label shown on the suggestion, when the category's default would be wrong. */
  evidence?: string;
  /** Finds matches by code instead of `pattern`, for rules a regular expression can't express well. */
  find?: (text: string) => { start: number; end: number }[];
}

const MONTH_NAMES = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
// Also in capitals ("14 AUG 1995"), as on bank statements and passports.
const MONTHS = `${MONTH_NAMES}|${MONTH_NAMES.toUpperCase()}`;
const DATE = `\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})|\\d{1,2}(?:st|nd|rd|th)?[ -](?:${MONTHS})\\.?,?[ -]\\d{4}|(?:${MONTHS})\\.? \\d{1,2},? \\d{4}|\\d{4}-\\d{2}-\\d{2}`;
// Spaces between the words are optional because OCR often merges them ("Dateof Birth").
const DOB_LABEL = `(?:D\\.? ?O\\.? ?B\\.?|(?:[Dd]ate|DATE|[Yy]ear|YEAR|[A-Z][A-Za-z]{1,3})[ .'’]?(?:of|OF)[ .'’]?(?:[Bb][il1]rth|BIRTH)|[Bb]irth ?[Dd]ate|[Bb]orn(?: on)?|जन्म ?(?:तिथि|की ?तारीख))`;

/** True if the day exists in that month and year (30 April, 29 February only in leap years). */
function realDay(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const days = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= days[m - 1];
}

const MONTH_INDEX = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A real calendar date, year 1900-2100. Numeric dates may be day/month or month/day. */
export function plausibleDate(s: string): boolean {
  const inRange = (y: number) => y >= 1900 && y <= 2100;
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (numeric) {
    const [a, b] = [Number(numeric[1]), Number(numeric[2])];
    const yy = Number(numeric[3]);
    // Two-digit years: 30-99 are 1900s, 00-29 are 2000s.
    const year = numeric[3].length === 2 ? (yy >= 30 ? 1900 + yy : 2000 + yy) : yy;
    return inRange(year) && (realDay(year, b, a) || realDay(year, a, b));
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return inRange(Number(iso[1])) && realDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const year = /(\d{4})$/.exec(s);
  if (!year || !inRange(Number(year[1]))) return false;
  // Month-name forms: "14 Aug 1995", "Aug 14, 1995".
  const month = MONTH_INDEX.findIndex((m) => s.toLowerCase().includes(m)) + 1;
  const day = /(?:^|\D)(\d{1,2})(?:st|nd|rd|th)?(?=\D)/.exec(s);
  return month > 0 && day ? realDay(Number(year[1]), month, Number(day[1])) : true;
}

/** Words that follow a "Name" label but are labels themselves, not names. */
const NOT_NAME_WORDS = new Set(
  'name date birth father mother spouse signature permanent account number income tax department government india card address gender male female dob of the and'.split(' '),
);
const NAME_LABEL = `(?:(?:[Ff]ull|[Ee]mployee|[Cc]andidate|[Aa]pplicant|[Cc]ustomer|[Aa]ccount [Hh]older(?:'s)?|[Ff]ather'?s|[Mm]other'?s|[Ss]pouse|[Gg]uardian'?s) )?(?:[Nn]ame|NAME|[Nn][ae](?:m|rn)e)|पिता का नाम|नाम|[SDWC]/[Oo]|[Nn]ominee|NOMINEE|[Hh]usband'?s [Nn]ame|(?:[Ss]ole|SOLE|[Ff]irst|FIRST|[Ss]econd|SECOND|[Jj]oint|JOINT|[Aa]ccount|ACCOUNT) (?:[Hh]older|HOLDER)`;
// A word, or an initial like "A." — so a full stop ends the name instead of
// pulling in the next sentence.
const NAME_WORD = `[A-Z](?:\\.|[A-Za-z'-]*)`;
// In two-column forms the next label follows the name on the same line
// ("Employee name Asha Testuser Employee ID ..."), so a name stops before
// a word that is usually a label.
const LABEL_WORDS = 'employee id department designation date pan aadhaar email mobile phone dob code no number gender address account bank uan ifsc pay emp grade location joining branch customer client member policy folio ref reference nominee relation status statement period type'.split(' ');
const ci = (w: string) => w.replace(/[a-z]/g, (c) => `[${c.toUpperCase()}${c}]`);
const NOT_A_LABEL = `(?!(?:${LABEL_WORDS.map(ci).join('|')})(?![A-Za-z]))`;
// A title before the name ("Mr. Rohan Mehta", "Smt Asha Devi") is skipped:
// it isn't private, and the name after it is what gets boxed.
const TITLE = `(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr|Shri|Smt|Sri|Kum|Prof|MR|MRS|MS|MISS|DR|SHRI|SMT|SRI|KUM|PROF)\\.?[ \\t]+)?`;
const NAME_VALUE = `${NAME_WORD}(?: ${NOT_A_LABEL}${NAME_WORD}){1,4}(?![A-Za-z0-9-])`;

const SEP = '[ -]?';

/** Words printed on ID cards and forms that are not people's names. */
const CARD_WORDS = new Set(
  'INCOME TAX DEPARTMENT GOVT GOVERNMENT OF INDIA PERMANENT ACCOUNT NUMBER CARD REPUBLIC ELECTION COMMISSION UNIQUE IDENTIFICATION AUTHORITY MALE FEMALE DRIVING LICENCE LICENSE PASSPORT SIGNATURE DATE BIRTH NAME FATHER FATHERS MOTHER ADDRESS THE AND DOB YEAR VALID TILL ISSUE ISSUED BANK STATEMENT TOTAL BALANCE PAN QR CODE AADHAAR VID ENROLMENT HELP CONTACT SECURITIES LIMITED LTD PVT PRIVATE NSDL CDSL DEMAT ACCOUNTS INSURANCE NONE WITH NATIONAL MUTUAL FUND FOLIOS FOLIO DETAILS TYPE POLICY POLICIES SINGLE'.split(' '),
);

/** Edges: not glued to other letters or digits. */
const L = '(?<![A-Za-z0-9])';
const R = '(?![A-Za-z0-9])';

/**
 * Labelled values: "<label> [No./Number] [:] <value>", value on the same
 * line or the next. Only the value is boxed. Used for numbers that have no
 * fixed format of their own, like bank account or folio numbers.
 */
function labelled(labels: string, value: string): RegExp {
  return new RegExp(
    `(?<![A-Za-z])(?:${labels})(?![A-Za-z])\\.?[ \t]*(?:[Nn]o\\.?|NO\\.?|[Nn]umber|NUMBER|#)?[ \t]*[:.#-]?[ \t]*\n?[ \t]*(${value})${R}`,
    'gd',
  );
}

const ACCOUNT_LABELS = [
  '[Aa](?:ccount|CCOUNT|/[Cc]|cct\\.?)',
  '[Ff]olio',
  'FOLIO',
  '[Pp]olicy',
  'POLICY',
  '[Cc]ustomer ?(?:ID|Id|[Nn]o)',
  'CUSTOMER ?ID',
  'CIF',
  'CRN',
  '[Ll]oan (?:[Aa]ccount|A/[Cc])',
  'UAN',
  'PRAN',
  'CKYC',
  'KIN',
  '[Mm]ember ?(?:ID|Id)',
  '[Ee]mp(?:loyee)?\\.? ?(?:ID|Id|[Cc]ode)',
  '[Rr]oll',
  '[Rr]egistration',
  '[Aa]pplication',
  '[Cc]onsumer',
  '[Cc]ertificate',
  '[Ss]ubscriber ?ID',
  '[Pp]atient ?ID',
  'MRN',
  'UHID',
  // Payslip and pension numbers. These need "No"/"A/c" after them, because a
  // bare "PF" on a payslip is followed by an amount, not a number.
  'E?PF (?:[Nn]o|NO|A/[Cc]|[Aa]ccount|[Nn]umber)',
  'ESIC? (?:[Nn]o|NO|[Nn]umber|IP ?[Nn]o)',
  'PPO',
  '[Rr]ation ?[Cc]ard',
  '[Ss]tudent ?(?:ID|Id)',
  '[Ee]nrol(?:l)?ment',
].join('|');
const ID_VALUE = '[A-Za-z0-9][A-Za-z0-9/-]{2,24}[A-Za-z0-9]';

const DP_LABELS = 'DP ?ID|D\\.P\\. ?ID|[Dd]epository [Pp]articipant ?ID';
const CLIENT_LABELS = '[Cc]lient ?(?:ID|Id|[Cc]ode)|CLIENT ?ID|BO ?ID|[Bb]eneficiary (?:[Oo]wner )?ID|[Dd]emat (?:[Aa]ccount|A/[Cc])';

const VEHICLE_STATES =
  'AN|AP|AR|AS|BR|CG|CH|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TN|TR|TS|UK|UP|WB';
const PIN_LABELS = 'PIN ?[Cc]ode|PIN|Pincode|PINCODE|[Pp]in ?[Cc]ode|[Pp]ostal [Cc]ode';
const ADDRESS_LABEL = '(?:(?:[Rr]esidential|[Pp]ermanent|[Cc]orrespondence|[Cc]urrent|[Mm]ailing|[Bb]illing|[Ss]hipping|[Hh]ome) )?(?:[Aa]ddress|ADDRESS)|पता';

export const RULES: Rule[] = [
  {
    // CDSL demat account (BO ID): 16 digits, DP part starts 12 or 13. Card
    // numbers never start with 12/13 at 16 digits, so this goes first.
    category: 'demat',
    pattern: new RegExp(`(?<![\\d-])1[23]\\d{6}${SEP}\\d{8}(?![\\d-])`, 'g'),
    validate: () => 'format-only',
    priority: 0.5,
  },
  {
    // NSDL demat account: "IN" + 6-digit DP ID + 8-digit client ID.
    category: 'demat',
    pattern: new RegExp(`${L}IN ?\\d{6}${SEP}\\d{8}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 0.5,
  },
  {
    category: 'credit_card',
    // 13 to 19 digits, optionally grouped with spaces or hyphens.
    pattern: new RegExp(`(?<![\\d-])\\d(?:${SEP}\\d){12,18}(?![\\d-])`, 'g'),
    validate: (m) => (luhnValid(m) && !/^(\d)\1+$/.test(m.replace(/\D/g, '')) ? 'format-and-checksum' : null),
    priority: 1,
  },
  {
    category: 'aadhaar',
    pattern: new RegExp(`(?<![\\d-])[2-9]\\d{3}${SEP}\\d{4}${SEP}\\d{4}(?![\\d-])`, 'g'),
    validate: (m) => (aadhaarValid(m) ? 'format-and-checksum' : null),
    priority: 2,
  },
  {
    // Contains a PAN inside it, so it must win over the PAN rule.
    category: 'gstin',
    pattern: new RegExp(`${L}\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]${R}`, 'g'),
    validate: (m) => (gstinValid(m) ? 'format-and-checksum' : null),
    priority: 2.5,
  },
  {
    category: 'pan',
    pattern: new RegExp(`(?<![A-Za-z0-9])[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z] ?\\d{4} ?[A-Z](?![A-Za-z0-9])`, 'g'),
    validate: () => 'format-only',
    priority: 3,
  },
  {
    category: 'email',
    // Allows a line break right after "@" or a dot, because long emails wrap.
    pattern: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@\n?(?:[A-Za-z0-9-]+\.\n?)+[A-Za-z]{2,}(?![A-Za-z0-9-])/g,
    validate: () => 'format-only',
    priority: 4,
  },
  {
    category: 'phone_in',
    // Optional +91 / 0091 / 0 prefix, then a 10-digit mobile starting 6-9,
    // with any single spaces or hyphens between digits: 9876543210,
    // 98765 43210, 98765-43210, 987 654 3210.
    pattern: /(?<![\d+])(?:(?:\+|00)?91[ -]?|0)?[6-9](?:[ -]?\d){9}(?![\d-])/g,
    validate: (m) => {
      const d = m.replace(/\D/g, '').replace(/^(0091|91|0)(?=[6-9]\d{9}$)/, '');
      return d.length === 10 && !/^(\d)\1{9}$/.test(d) ? 'format-only' : null;
    },
    priority: 5,
  },
  {
    category: 'ssn_us',
    // Requires the AAA-GG-SSSS hyphen form; excludes ranges never issued.
    pattern: /(?<![\d-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 6,
  },
  {
    category: 'dob',
    // Only dates next to a birth-date label (same line or the next line).
    // Dates on their own are everywhere in documents and mostly harmless.
    // One blank line between label and date is allowed: the image reader often puts one there.
    pattern: new RegExp(`(?<![A-Za-z])${DOB_LABEL}[^\\d\\n]{0,40}(?:\\n[ \\t]*){0,2}[^\\d\\n]{0,20}?(${DATE})(?!\\d)`, 'gd'),
    group: 1,
    validate: (m) => (plausibleDate(m) ? 'format-only' : null),
    priority: 7,
  },
  {
    category: 'name',
    // A capitalised name right after a "Name" label, e.g. "Employee name: Asha
    // Testuser" or a bilingual card label "नाम / Name" with the name below it.
    // A short junk line between label and value (OCR reads card borders as "|") is allowed.
    pattern: new RegExp(`(?<![A-Za-z])(?:${NAME_LABEL})(?![A-Za-z])[^\\n:]{0,20}?:?[ \\t]*(?:\\n[^A-Za-z\\n]{0,4})?\\n?[ \\t]*${TITLE}(${NAME_VALUE})`, 'gd'),
    group: 1,
    validate: (m) => {
      const words = m.toLowerCase().split(/\s+/);
      if (words.some((w) => NOT_NAME_WORDS.has(w.replace(/[^a-z]/g, '')))) return null;
      return 'format-only';
    },
    priority: 8,
  },
  {
    category: 'aadhaar',
    // Aadhaar Virtual ID: 16 digits, often in groups of four, next to its label.
    // Above the card rule: a VID can pass the card checksum by chance.
    pattern: labelled('VID|Virtual ID|VIRTUAL ID', '\\d{4} ?\\d{4} ?\\d{4} ?\\d{4}'),
    group: 1,
    validate: () => 'format-only',
    priority: 0.85,
    evidence: 'Aadhaar Virtual ID',
  },
  {
    category: 'address',
    // An address with no label, found by its PIN code: a real one (India
    // Post's list) with its own town, district or state next to it. Lines
    // above are taken in while they read like an address (see addresses.ts).
    // Ahead of names, so "Lakshmi Nagar" inside an address stays part of it.
    pattern: /(?!)/g,
    find: (text) => findAddresses(text).filter((h) => h.place),
    validate: () => 'format-only',
    priority: 8.1,
    evidence: 'PIN code matches the town',
  },
  {
    category: 'address',
    // The same, where the town isn't written but address words are ("Flat",
    // "Road", "Nagar").
    pattern: /(?!)/g,
    find: (text) => findAddresses(text).filter((h) => !h.place),
    validate: () => 'format-only',
    priority: 8.1,
    evidence: 'Real PIN code in an address',
  },
  {
    category: 'name',
    // A name anywhere, no label needed, if it's made of common Indian first
    // names and surnames (bundled list; see indianNames.ts).
    pattern: /(?!)/g,
    find: (text) => findIndianNames(text).filter((h) => !h.byModel),
    validate: () => 'format-only',
    priority: 8.2,
    evidence: 'Common Indian name',
  },
  {
    category: 'name',
    // The same, where a word isn't on the list but the tiny on-device name
    // model says it looks like an Indian name (see nameModel.ts).
    pattern: /(?!)/g,
    find: (text) => findIndianNames(text).filter((h) => h.byModel),
    validate: () => 'format-only',
    priority: 8.3,
    evidence: 'Looks like an Indian name',
  },
  {
    category: 'passport',
    // Indian passport: a letter (not Q, X or Z), then 7 digits, first and last not 0.
    pattern: new RegExp(`${L}[A-PR-WY][1-9]\\d ?\\d{4}[1-9]${R}`, 'g'),
    validate: () => 'format-only',
    priority: 9,
  },
  {
    category: 'voter_id',
    // EPIC number: 3 letters + 7 digits.
    pattern: new RegExp(`${L}[A-Z]{3}\\d{7}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 9,
  },
  {
    category: 'driving_licence',
    // State code, RTO code, year of issue (19xx/20xx), 7-digit serial.
    pattern: new RegExp(`${L}[A-Z]{2}[ -]?\\d{2}[ -]?(?:19|20)\\d{2}[ -]?\\d{7}${R}`, 'g'),
    validate: () => 'format-only',
    // Above cards: its 13 digits can pass the card checksum by chance, and a
    // card match would leave the state letters ("MH") showing.
    priority: 0.95,
  },
  {
    category: 'vehicle',
    pattern: new RegExp(`${L}(?:(?:${VEHICLE_STATES})[ -]?\\d{1,2}[ -]?[A-Z]{1,3}[ -]?\\d{4}|\\d{2} ?BH ?\\d{4} ?[A-Z]{1,2})${R}`, 'g'),
    validate: () => 'format-only',
    priority: 10,
  },
  {
    category: 'abha',
    // Ayushman Bharat Health Account: 14 digits as 2-4-4-4.
    pattern: /(?<![\d-])\d{2}-\d{4}-\d{4}-\d{4}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 10,
  },
  {
    category: 'iban',
    pattern: new RegExp(`${L}[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?${R}`, 'g'),
    validate: (m) => (ibanValid(m) ? 'format-and-checksum' : null),
    priority: 2.6,
  },
  {
    category: 'upi',
    // handle@bank, with no dot after the @ (that would be an email).
    pattern: /(?<![\w.@-])[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}(?![\w.@-])/g,
    validate: () => 'format-only',
    priority: 4.5,
  },
  {
    category: 'ifsc',
    // Bank branch code: 4 letters, a zero, then 6 letters or digits. Not secret
    // by itself, but next to an account number it names the exact branch.
    pattern: new RegExp(`${L}[A-Z]{4}0[A-Z0-9]{6}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 4.6,
  },
  {
    category: 'demat',
    pattern: labelled(DP_LABELS, 'IN ?\\d{6}|\\d{8}'),
    group: 1,
    validate: () => 'format-only',
    priority: 0.8,
  },
  {
    category: 'demat',
    pattern: labelled(CLIENT_LABELS, ID_VALUE),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    // A label is stronger evidence than a shape, so labelled numbers win over
    // shape-only rules like cards (a bank account can pass the card checksum).
    priority: 0.8,
  },
  {
    category: 'account_id',
    pattern: labelled(ACCOUNT_LABELS, ID_VALUE),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    priority: 0.9,
  },
  {
    category: 'address',
    // Rest of the line after an "Address" label; if the label ends its line, the next line.
    // Stops at a column break (a tab, see normalize.ts), so it never takes in
    // the next column's label and value.
    pattern: new RegExp(`(?<![A-Za-z])(?:${ADDRESS_LABEL})(?![A-Za-z])[ \\t]*[:.-]?[ \\t]*\\n?[ \\t]*([^\\n\\t]{8,160})`, 'gd'),
    group: 1,
    // A real address has letters and a number or a comma.
    validate: (m) => (/[A-Za-z]{3}/.test(m) && /\d|,/.test(m) ? 'format-only' : null),
    priority: 13,
  },
  {
    category: 'address',
    // In running text: "residing at 12, Lake View, Pune 411045". Ends at the PIN code,
    // so the rest of the sentence stays readable.
    pattern: /(?<![A-Za-z])(?:[Rr]esiding at|[Rr]esident of|[Ll]iving at|R\/[Oo]:?)[ \t]+([^\n\t]{4,120}?(?<!\d)[1-9]\d{2} ?\d{3}(?!\d))/dg,
    group: 1,
    validate: (m) => (/[A-Za-z]{3}/.test(m) ? 'format-only' : null),
    priority: 13,
  },
  {
    category: 'address',
    // Indian PIN code next to its label.
    pattern: labelled(PIN_LABELS, '[1-9]\\d{2} ?\\d{3}'),
    group: 1,
    validate: (m) => (isRealPin(m) ? 'format-only' : null),
    priority: 13,
    evidence: 'Real PIN code',
  },
  {
    category: 'address',
    // A PIN code India Post doesn't list, next to its label: still flagged
    // (new codes, or OCR misreading a digit), on the label alone.
    pattern: labelled(PIN_LABELS, '[1-9]\\d{2} ?\\d{3}'),
    group: 1,
    validate: () => 'format-only',
    priority: 13.1,
  },
  {
    category: 'masked_id',
    // Partly hidden IDs like HBXXXXXX6H or ****1234 still identify people when combined.
    pattern: /(?<![A-Za-z0-9*•])(?=[A-Za-z0-9*•]*[0-9])(?=[A-Za-z0-9*•]*(?:[Xx]{4}|[*•]{4}))[A-Za-z0-9]{0,8}(?:[Xx*•]{4,})[A-Za-z0-9]{0,8}(?![A-Za-z0-9*•])/g,
    validate: (m) => (m.length >= 6 && m.length <= 24 ? 'format-only' : null),
    priority: 14,
  },
  {
    category: 'long_number',
    // Any other run of 9 or more digits: account numbers without a label,
    // reference numbers. Last priority, so every named rule wins first.
    pattern: /(?<![\d.,/-])\d{9,18}(?![\d.,/-])/g,
    validate: (m) => (/^(\d)\1+$/.test(m) ? null : 'format-only'),
    priority: 20,
  },
  {
    category: 'email',
    // OCR only: the image reader often puts a space before or after the "@".
    pattern: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+ ?@ ?(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?![A-Za-z0-9-])/g,
    validate: (m) => (/ ?@ ?/.test(m) && / /.test(m) ? 'format-only' : null),
    priority: 4.1,
    ocrOnly: true,
  },
  {
    category: 'ifsc',
    // OCR only: the zero in a branch code is often read as the letter O.
    pattern: /(?<![A-Za-z0-9])[A-Z]{4}O[A-Z0-9]{6}(?![A-Za-z0-9])/g,
    validate: (m) => (/\d/.test(m.slice(5)) ? 'format-only' : null),
    priority: 20.1,
    ocrOnly: true,
  },
  {
    category: 'pan',
    // OCR only: a 10-character token that is a PAN once look-alikes are fixed.
    pattern: /(?<![A-Za-z0-9|])[A-Za-z0-9|]{5} ?[A-Za-z0-9|]{4} ?[A-Za-z0-9|](?![A-Za-z0-9|])/g,
    validate: (m) => (ocrPan(m) && !/^[A-Z]{3}[A-Z]{2}\d{4}[A-Z]$/.test(m.replace(/\s/g, '')) ? 'format-only' : null),
    priority: 3.1,
    ocrOnly: true,
  },
  {
    category: 'aadhaar',
    // OCR only: 12 digits in 4-4-4 groups, with look-alike letters read as digits.
    pattern: /(?<![A-Za-z0-9|])[0-9OoDQIl|ZSBG]{4}[ -]?[0-9OoDQIl|ZSBG]{4}[ -]?[0-9OoDQIl|ZSBG]{4}(?![A-Za-z0-9|])/g,
    validate: (m) => (ocrAadhaar(m) ? 'format-and-checksum' : null),
    priority: 2.1,
    ocrOnly: true,
  },
  {
    category: 'name',
    // OCR only: on ID cards the "Name" label is often unreadable (small,
    // bilingual, patterned background), but the name itself is a line of 2-4
    // capitalised words. Card headings are excluded.
    pattern: /(?<=^|\n)[ \t]*([A-Z]{2,}(?: [A-Z]{1,}\.?){1,3})[ \t]*[^A-Za-z\n]{0,3}(?=\n|$)/gd,
    group: 1,
    validate: (m) => {
      const words = m.replace(/\./g, '').split(' ');
      if (words.some((w) => CARD_WORDS.has(w))) return null;
      return words.filter((w) => w.length >= 2).length >= 2 ? 'format-only' : null;
    },
    priority: 8.5,
    ocrOnly: true,
    evidence: 'Capitals on a card',
  },
];
