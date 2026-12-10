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
}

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
];
