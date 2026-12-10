/** Regression tests for the detection bugs found in review round 2 (GPT, Gemini). */
import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { ocrAadhaar, ocrPan, plausibleDate } from '../../src/detect/rules';

const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text]);

describe('addresses', () => {
  it('finds an address with numbers but no commas', () => {
    expect(found('Address: Flat 402 Sunshine Heights Pune 411006')).toContainEqual(['address', 'Flat 402 Sunshine Heights Pune 411006']);
    expect(found('Address: 123 MG Road Bengaluru 560001')).toContainEqual(['address', '123 MG Road Bengaluru 560001']);
  });
  it('stops at a column break instead of taking in the next column', () => {
    const hits = found('Address: 12 MG Road Pune\tPay date: 30/11/2026');
    expect(hits).toContainEqual(['address', '12 MG Road Pune']);
  });
});

describe('names after a title', () => {
  it.each([
    ['Customer Name: Mr. Rohan Mehta', 'Rohan Mehta'],
    ['Name: Smt Asha Testuser', 'Asha Testuser'],
    ['Name: DR. Neha Kulkarni', 'Neha Kulkarni'],
  ])('%s', (text, name) => {
    expect(found(text)).toContainEqual(['name', name]);
  });
});

describe('dates of birth', () => {
  it('reads months in capitals', () => {
    expect(found('DOB: 14 AUG 1995')).toEqual([['dob', '14 AUG 1995']]);
    expect(found('Date of Birth: 15-AUG-1992')).toEqual([['dob', '15-AUG-1992']]);
  });
  it('rejects days that do not exist', () => {
    for (const d of ['31/02/2020', '29/02/2019', '31/04/2024', '30 Feb 1990']) expect(plausibleDate(d), d).toBe(false);
    for (const d of ['29/02/2024', '30/04/2024', '14/08/1995', '29 Feb 2000']) expect(plausibleDate(d), d).toBe(true);
  });
});

describe('OCR look-alikes', () => {
  it('does not read ordinary words as a PAN or an Aadhaar number', () => {
    expect(ocrPan('DISABILITY')).toBeNull();
    expect(ocrAadhaar('IIOO SSBB GGZZ')).toBeNull();
  });
  it('still fixes a few misread characters', () => {
    expect(ocrPan('ABCPM1Z34Q')).toBe('ABCPM1234Q');
  });
});
