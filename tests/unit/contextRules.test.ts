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
