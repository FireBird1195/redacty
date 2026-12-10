import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { buildPageText, normalizeChar } from '../../src/detect/normalize';
import type { TextRun } from '../../src/pdf/text';

const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text]);
const cats = (text: string) => findMatches(text).map((m) => m.rule.category);

describe('true positives', () => {
  it.each([
    ['PAN: ABCPT1234Q', 'pan', 'ABCPT1234Q'],
    ['pan ABCPT 1234 Q issued', 'pan', 'ABCPT 1234 Q'],
    ['Aadhaar 2345 6789 0124', 'aadhaar', '2345 6789 0124'],
    ['UID:234567890124.', 'aadhaar', '234567890124'],
    ['Mobile +91 98765 43210', 'phone_in', '+91 98765 43210'],
    ['call 9876543210 now', 'phone_in', '9876543210'],
    ['Tel 09876-543210', 'phone_in', '09876-543210'],
    ['mail asha.testuser@example.com today', 'email', 'asha.testuser@example.com'],
    ['first.last+tag@sub.example.co.in', 'email', 'first.last+tag@sub.example.co.in'],
    ['Card 4111 1111 1111 1111', 'credit_card', '4111 1111 1111 1111'],
    ['Amex 3782-822463-10005', 'credit_card', '3782-822463-10005'],
    ['SSN 123-45-6789', 'ssn_us', '123-45-6789'],
  ])('%s', (text, category, match) => {
    expect(found(text)).toEqual([[category, match]]);
  });
});

describe('false positives we deliberately avoid', () => {
  it.each([
    ['card number that fails Luhn', 'Ref 4111 1111 1111 1112'],
    ['12 digits starting with 1 (not Aadhaar)', 'Order 1234 5678 9012'],
    ['12 digits with a bad Aadhaar checksum', 'Invoice 2345 6789 0123'],
    ['PAN-like code with invalid 4th letter', 'Code ABCXT1234Q'],
    ['PAN-like text inside a longer word', 'XABCPT1234QX'],
    ['lowercase PAN-like text', 'abcpt1234q'],
    ['all-same-digit phone', '9999999999'],
    ['SSN in a never-issued range', '000-12-3456 and 666-12-3456 and 900-12-3456'],
    ['dates and amounts', 'Paid INR 18,40,000 on 2026-01-01 at 10:30'],
  ])('%s', (_label, text) => {
    expect(found(text)).toEqual([]);
  });

  // These used to be ignored. Since the "other long number" and UPI rules,
  // they are still not called phones, SSNs or emails, but they are suggested
  // under a more honest heading, because hiding too much is the safer mistake.
  it.each([
    ['Call 5876543210', 'long_number'],
    ['123456789', 'long_number'],
    ['user@localhost', 'upi'],
  ])('%s is suggested only as %s', (text, category) => {
    expect(cats(text)).toEqual([category]);
  });
});

describe('overlaps resolve to the strongest category', () => {
  it('a valid card number is not also reported as a phone number', () => {
    expect(cats('4111 1111 1111 1111')).toEqual(['credit_card']);
  });
  it('several identifiers on one line are all found', () => {
    expect(cats('PAN ABCPT1234Q, phone 9876543210, email a@b.co')).toEqual(['pan', 'phone_in', 'email']);
  });
});

describe('normalisation', () => {
  it('turns full-width digits, odd dashes and non-breaking spaces into plain ones', () => {
    expect('１２３'.split('').map(normalizeChar).join('')).toBe('123');
    expect(normalizeChar('–')).toBe('-');
    expect(normalizeChar(' ')).toBe(' ');
  });
  it('finds a phone number typed with full-width digits', () => {
    const text = '９８７６５４３２１０'.split('').map(normalizeChar).join('');
    expect(cats(text)).toEqual(['phone_in']);
  });
});

const run = (str: string, left: number, right: number, baseline = 700, hasEOL = false): TextRun => ({
  str,
  box: { left, right, bottom: baseline - 3, top: baseline + 12 },
  size: 12,
  hasEOL,
});

describe('multi-token matching (identifier split across text pieces)', () => {
  it('joins touching pieces without inserting a space', () => {
    const { text } = buildPageText([run('ABCPT', 85, 125), run('1234', 125, 152), run('Q', 152, 161)]);
    expect(text).toBe('ABCPT1234Q');
    expect(cats(text)).toEqual(['pan']);
  });
  it('inserts a space for a visible gap', () => {
    expect(buildPageText([run('PAN:', 50, 78), run('ABCPT1234Q', 85, 150)]).text).toBe('PAN: ABCPT1234Q');
  });
  it('inserts a line break between lines, and an email wrapped after @ is still found', () => {
    const { text } = buildPageText([run('asha.testuser@', 50, 140, 640), run('example.com', 50, 120, 624)]);
    expect(text).toBe('asha.testuser@\nexample.com');
    expect(found(text)).toEqual([['email', 'asha.testuser@\nexample.com']]);
  });
  it('keeps a source for every real character', () => {
    const { text, sources } = buildPageText([run('AB', 0, 10), run('CD', 30, 40)]);
    expect(text).toBe('AB CD');
    expect(sources.map((s) => (s ? `${s.run}:${s.index}` : '-'))).toEqual(['0:0', '0:1', '-', '1:0', '1:1']);
  });
  it('marks a wide gap (a column break) with a tab', () => {
    const { text, sources } = buildPageText([run('AB', 0, 10), run('CD', 60, 70)]);
    expect(text).toBe('AB\tCD');
    expect(sources).toHaveLength(5);
  });
});
