import type { DetectionCategory, ValidationLevel } from '../types/detection';
import { aadhaarValid, luhnValid, PAN_HOLDER_TYPES } from './validators';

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
}

const MONTHS = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DATE = `\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})|\\d{1,2}(?:st|nd|rd|th)?[ -](?:${MONTHS})\\.?,?[ -]\\d{4}|(?:${MONTHS})\\.? \\d{1,2},? \\d{4}|\\d{4}-\\d{2}-\\d{2}`;
const DOB_LABEL = `(?:D\\.? ?O\\.? ?B\\.?|[Dd]ate of [Bb]irth|DATE OF BIRTH|[Bb]irth ?[Dd]ate|[Bb]orn(?: on)?|जन्म ?(?:तिथि|की ?तारीख))`;

/** A plausible calendar date: day 1-31, month 1-12, year 1900-2100 (numeric forms). */
export function plausibleDate(s: string): boolean {
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (numeric) {
    const [a, b] = [Number(numeric[1]), Number(numeric[2])];
    const year = numeric[3].length === 2 ? 2000 : Number(numeric[3]);
    // Accept day/month or month/day order.
    const ok = (d: number, m: number) => d >= 1 && d <= 31 && m >= 1 && m <= 12;
    return (ok(a, b) || ok(b, a)) && year >= 1900 && year <= 2100;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return Number(iso[1]) >= 1900 && Number(iso[1]) <= 2100 && Number(iso[2]) <= 12 && Number(iso[3]) <= 31;
  const year = /(\d{4})$/.exec(s);
  return !!year && Number(year[1]) >= 1900 && Number(year[1]) <= 2100;
}

/** Words that follow a "Name" label but are labels themselves, not names. */
const NOT_NAME_WORDS = new Set(
  'name date birth father mother spouse signature permanent account number income tax department government india card address gender male female dob of the and'.split(' '),
);
const NAME_LABEL = `(?:(?:[Ff]ull|[Ee]mployee|[Cc]andidate|[Aa]pplicant|[Cc]ustomer|[Aa]ccount [Hh]older(?:'s)?|[Ff]ather'?s|[Mm]other'?s|[Ss]pouse|[Gg]uardian'?s) )?(?:[Nn]ame|NAME)|पिता का नाम|नाम`;
const NAME_VALUE = `[A-Z][A-Za-z.'-]*(?: [A-Z][A-Za-z.'-]*){1,4}`;

const SEP = '[ -]?';

export const RULES: Rule[] = [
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
    pattern: new RegExp(`(?<![A-Za-z])${DOB_LABEL}[^\\d\\n]{0,40}\\n?[^\\d\\n]{0,20}?(${DATE})(?!\\d)`, 'gd'),
    group: 1,
    validate: (m) => (plausibleDate(m) ? 'format-only' : null),
    priority: 7,
  },
  {
    category: 'name',
    // A capitalised name right after a "Name" label, e.g. "Employee name: Asha
    // Testuser" or a bilingual card label "नाम / Name" with the name below it.
    pattern: new RegExp(`(?<![A-Za-z])(?:${NAME_LABEL})(?![A-Za-z])[^\\n:]{0,20}?:?[ \\t]*\\n?[ \\t]*(${NAME_VALUE})`, 'gd'),
    group: 1,
    validate: (m) => {
      const words = m.toLowerCase().split(/\s+/);
      if (words.some((w) => NOT_NAME_WORDS.has(w.replace(/[^a-z]/g, '')))) return null;
      return 'format-only';
    },
    priority: 8,
  },
];
