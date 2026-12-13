import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { plausibleDate } from '../../src/detect/rules';

const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text]);

describe('date of birth (only next to a birth-date label)', () => {
  it.each([
    ['DOB: 12/03/1990', '12/03/1990'],
    ['D.O.B. 05-11-1988', '05-11-1988'],
    ['Date of Birth: 1 January 1990', '1 January 1990'],
    ['Date of Birth\n14.08.1995', '14.08.1995'],
    ['जन्म तिथि / Date of Birth\n12/03/1990', '12/03/1990'],
    ['Born on March 5, 1992', 'March 5, 1992'],
    ['DATE OF BIRTH 1990-03-12', '1990-03-12'],
  ])('%s', (text, value) => {
    expect(found(text)).toEqual([['dob', value]]);
  });
  it('leaves other dates alone', () => {
    expect(found('Invoice date: 12/03/2024. Due 2024-04-01.')).toEqual([]);
  });
  it('rejects impossible dates', () => {
    expect(found('DOB: 45/19/1990')).toEqual([]);
    expect(plausibleDate('31/12/1899')).toBe(false);
  });
});

describe('names (only after a name label)', () => {
  it.each([
    ['Employee name: Asha Testuser', 'Asha Testuser'],
    ["Father's Name\nRAMESH KUMAR TESTUSER", 'RAMESH KUMAR TESTUSER'],
    ['नाम / Name\nASHA TESTUSER', 'ASHA TESTUSER'],
    ['Name: A. K. Testuser', 'A. K. Testuser'],
  ])('%s', (text, value) => {
    expect(found(text)).toEqual([['name', value]]);
  });
  it.each([
    ['a label followed by another label', 'Name\nDate of Birth'],
    ['a single word (too ambiguous)', 'Name: Asha'],
    ['lowercase words', 'file name: report final'],
    ['"name" inside another word', 'Username: Asha Testuser'],
  ])('ignores %s', (_label, text) => {
    expect(found(text)).toEqual([]);
  });
  it('stops before the next label in a two-column form', () => {
    const found = findMatches('Employee name Asha Testuser Employee ID EMP-00417');
    expect(found.find((m) => m.rule.category === 'name')?.text).toBe('Asha Testuser');
    expect(findMatches('Name Ravi Kumar Date of joining 01/02/2020').find((m) => m.rule.category === 'name')?.text).toBe('Ravi Kumar');
    expect(findMatches('Customer name Neha Kulkarni Customer ID CUST-30411').find((m) => m.rule.category === 'name')?.text).toBe('Neha Kulkarni');
  });

  it('redacts the value, not the label', () => {
    const [m] = findMatches('Employee name: Asha Testuser');
    expect('Employee name: Asha Testuser'.slice(m.start, m.end)).toBe('Asha Testuser');
  });
});

describe('trailing punctuation', () => {
  it('a name at the end of a sentence does not include the full stop', () => {
    expect(found('Held in the Single Name of ASHA TESTUSER. Thank you')).toContainEqual(['name', 'ASHA TESTUSER']);
  });
});

import { ocrAadhaar, ocrPan } from '../../src/detect/rules';
import { findMatches as fm } from '../../src/detect/match';

describe('OCR look-alike characters', () => {
  it('fixes letters and digits by their position in a PAN', () => {
    expect(ocrPan('ABCPTl234Q')).toBe('ABCPT1234Q');
    expect(ocrPan('A8CPT12S4Q')).toBe('ABCPT1254Q');
    expect(ocrPan('ABCPT1234')).toBeNull();
  });
  it('fixes look-alikes in an Aadhaar number and still checks its checksum', () => {
    expect(ocrAadhaar('Z345 6789 O124')).toBe('234567890124');
    expect(ocrAadhaar('Z345 6789 O125')).toBeNull();
  });
  it('only applies to text read from images', () => {
    expect(fm('ID ABCPTl234Q').map((m) => m.rule.category)).toEqual([]);
    expect(fm('ID ABCPTl234Q', { ocr: true }).map((m) => [m.rule.category, m.text])).toEqual([['pan', 'ABCPTl234Q']]);
  });
  it('finds a capitalised name line on a card when the label is unreadable, but not card headings', () => {
    const text = 'INCOME TAX DEPARTMENT\nGOVT OF INDIA\nABCPT1234Q\nASHA TESTUSER 1\nDate of Birth\n14/08/1995\n';
    const got = fm(text, { ocr: true }).map((m) => [m.rule.category, m.text]);
    expect(got).toContainEqual(['name', 'ASHA TESTUSER']);
    expect(got).not.toContainEqual(['name', 'INCOME TAX DEPARTMENT']);
    expect(got).not.toContainEqual(['name', 'GOVT OF INDIA']);
    expect(fm(text).map((m) => m.rule.category)).not.toContain('name');
  });
  it('accepts labels with words run together by OCR', () => {
    expect(fm('Dateof Birth\n14/08/1995', { ocr: true }).map((m) => m.text)).toEqual(['14/08/1995']);
    expect(fm('Year of Birth 1995-08-14').map((m) => m.rule.category)).toEqual(['dob']);
  });
  it('a PAN after "Permanent Account Number" is a PAN, not an account number', () => {
    expect(fm('Permanent Account Number\nABCPT1234Q').map((m) => m.rule.category)).toEqual(['pan']);
  });
});

describe('empty fields are never suggested', () => {
  it.each(['NOMINEE\nNOT REGISTERED', 'Nominee: Not Registered', 'Name: NA', 'Nominee Name: N/A', 'AADHAAR NUMBER\nNot Registered', 'Father Name: NIL'])('%s', (text) => {
    expect(found(text)).toEqual([]);
  });
  it('still finds a real name after the same label', () => {
    expect(found('Nominee: Asha Testuser').length).toBe(1);
  });
});

describe('account holders are names', () => {
  it.each([['SOLE HOLDER\nAsha Testuser', 'Asha Testuser'], ['First Holder: ASHA TESTUSER', 'ASHA TESTUSER']])('%s', (text, value) => {
    expect(found(text)).toEqual([['name', value]]);
  });
});

describe('what the image reader does to text', () => {
  const ocr = (text: string) => findMatches(text, { ocr: true }).map((m) => [m.rule.category, m.text]);
  it('a blank line between "Date of Birth" and the date', () => {
    expect(found('Date of Birth\n\n03/06/1984')).toEqual([['dob', '03/06/1984']]);
    expect(found("Date.of'Birth\n10/05/1989")).toEqual([['dob', '10/05/1989']]);
  });
  it('a space next to the @ of an email, only in text read from an image', () => {
    expect(ocr('Registered Email\nayesha.patel05 @example.com')).toEqual([['email', 'ayesha.patel05 @example.com']]);
    expect(found('send to ayesha @example.com')).toEqual([]);
  });
  it('a branch code whose zero was read as the letter O', () => {
    expect(ocr('IFSC KRQDO068084')).toEqual([['ifsc', 'KRQDO068084']]);
    expect(found('IFSC KRQDO068084')).toEqual([]);
  });
});
