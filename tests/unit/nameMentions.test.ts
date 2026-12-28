import { describe, expect, it } from 'vitest';
import { findInOtherScript, hindiSounds, latinSounds } from '../../src/detect/crossScript';
import { findLikelyNames } from '../../src/detect/globalNames';
import { detectOnPage, findMatches, newMentions } from '../../src/detect/match';
import { findNameMentions } from '../../src/detect/nameMentions';
import type { TextRun } from '../../src/pdf/text';

// Every person and company here is invented.
const mentions = (text: string, ...names: string[]) => findNameMentions(text, names.map((n) => ({ text: n }))).map((m) => text.slice(m.start, m.end));
const lines = (text: string): TextRun[] =>
  text.split('\n').map((str, i) => ({ str, size: 10, hasEOL: true, box: { left: 0, right: str.length * 5, bottom: 1000 - i * 12, top: 1010 - i * 12 } }));
const onPage = (text: string) => detectOnPage(lines(text), [0, 0, 600, 1100], 0).map((c) => [c.category, c.matchedText]);

describe('other mentions of a known person', () => {
  it.each([
    ['Pay Eleanor Whitcombe today', 'Eleanor Whitcombe'],
    ['signed by ELEANOR WHITCOMBE', 'ELEANOR WHITCOMBE'],
    ['Whitcombe, Eleanor (tenant)', 'Whitcombe, Eleanor'],
    ['named by E. Whitcombe.', 'E. Whitcombe'],
    ['Whitcombe, E. shall return', 'Whitcombe, E.'],
    ["not to discuss Eleanor's employment", 'Eleanor'],
    ['agreed that Whitcombe may', 'Whitcombe'],
    ['with Eleanor\nWhitcombe on', 'Eleanor\nWhitcombe'],
  ])('%s', (text, value) => {
    expect(mentions(text, 'Eleanor Whitcombe')).toEqual([value]);
  });

  it('leaves out middle names, or writes them as initials', () => {
    expect(mentions('James Whitaker and J.R. Whitaker', 'James Robert Whitaker')).toEqual(['James Whitaker', 'J.R. Whitaker']);
  });

  it('finds the full name when only "Ms Whitcombe" is known', () => {
    expect(mentions('Eleanor Whitcombe agrees. Eleanor signs.', 'Whitcombe')).toEqual(['Eleanor Whitcombe', 'Eleanor']);
  });

  it('works with accents', () => {
    expect(mentions('La señora García firmó', 'Lucía García')).toEqual(['García']);
  });

  it.each([
    ['everyday words', 'The market price is a grant', 'Grant Price'],
    ['everyday words, capitalised', 'Price: 40. Mark the page.', 'Mark Price'],
    ['part of another name', 'Whitcombe House, near Whitcombe Road', 'Eleanor Whitcombe'],
    ['another person', 'Edward Marlowe', 'Eleanor Whitcombe'],
    ['lower case', 'the eleanor file', 'Eleanor Whitcombe'],
  ])('leaves alone %s', (_label, text, name) => {
    expect(mentions(text, name)).toEqual([]);
  });

  it('does not look for one word of a name found by a weak check', () => {
    expect(findNameMentions('Whitcombe signed', [{ text: 'Eleanor Whitcombe', weak: true }])).toEqual([]);
  });

  it('skips what is already found', () => {
    const text = 'Eleanor Whitcombe, then Eleanor';
    expect(newMentions(text, [{ text: 'Eleanor Whitcombe' }], [[0, 17]])).toEqual([{ start: 24, end: 31 }]);
  });
});

describe('a contract', () => {
  const text = [
    'This agreement is made on 3 November 2026 between Eleanor Whitcombe, of 18 Larkspur',
    'Close, Bristol BS6 5QT ("Ms Whitcombe"), and Harrowgate Logistics Ltd ("the Company").',
    "Eleanor Whitcombe agrees. The Company agrees not to discuss Eleanor's employment.",
    'Whitcombe, E. shall return the laptop to any employer named by E. Whitcombe.',
  ].join('\n');
  it('hides every form of the name, the wrapped address and the company, and nothing else', () => {
    expect(onPage(text).sort()).toEqual(
      [
        ['name', 'Eleanor Whitcombe'],
        ['address', '18 Larkspur Close, Bristol BS6 5QT'],
        ['name', 'Whitcombe'],
        ['company', 'Harrowgate Logistics Ltd'],
        ['name', 'Eleanor Whitcombe'],
        ['name', 'Eleanor'],
        ['name', 'Whitcombe, E.'],
        ['name', 'E. Whitcombe'],
      ].sort(),
    );
  });
});

describe('names no list has', () => {
  const likely = (text: string) => findLikelyNames(text).map((m) => text.slice(m.start, m.end));
  it('takes a clear first name with an unknown surname', () => {
    expect(likely('Present: Imran Dhobi, Rahul Kailasam and Eleanor Q. Whitcombe')).toEqual(['Imran Dhobi', 'Rahul Kailasam', 'Eleanor Q. Whitcombe']);
  });
  it.each(['Victoria Station', 'Lincoln Memorial Trust', 'Mark Sheet', 'Grant Approval', 'Contact Eleanor Regatta Club', 'Rose Garden'])('leaves alone %s', (text) => {
    expect(likely(text)).toEqual([]);
  });
});

describe('the same name in Hindi and English', () => {
  it.each([
    ['त्रिलोक', 'Trilok'],
    ['सिंह', 'Singh'],
    ['शर्मा', 'Sharma'],
    ['ज्योत्सना', 'Jyotsna'],
    ['चौहान', 'Chauhan'],
    ['लक्ष्मी', 'Lakshmi'],
    ['राठौड़', 'Rathor'],
    ['विजय', 'Vijay'],
  ])('%s sounds like %s', (hindi, latin) => {
    expect(hindiSounds(hindi)).toBe(latinSounds(latin));
  });

  it('finds one from the other', () => {
    const text = 'त्रिलोक गहलोत\nTrilok Gehlot\nउत्तर प्रदेश\nUttar Pradesh';
    expect(findInOtherScript(text, [{ text: 'त्रिलोक गहलोत' }]).map((m) => text.slice(m.start, m.end))).toEqual(['Trilok Gehlot']);
    expect(findInOtherScript(text, [{ text: 'Trilok Gehlot' }]).map((m) => text.slice(m.start, m.end))).toEqual(['त्रिलोक गहलोत']);
  });
});

describe('a name found only in part', () => {
  it('grows to the whole name when the Hindi line has it', () => {
    expect(onPage('To\nबाबूलाल प्रसाद कुरैशी\nBabulal Prasad Qureshi\nHouse 124')).toEqual([
      ['name', 'बाबूलाल प्रसाद कुरैशी'],
      ['name', 'Babulal Prasad Qureshi'],
    ]);
  });
});

describe('labels and companies', () => {
  const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text]);
  it.each([
    ['Arrendatario: Lucía Fernández de la Torre', 'name', 'Lucía Fernández de la Torre'],
    ['Pasaporte: Z4417702', 'passport', 'Z4417702'],
    ['Domicilio: Calle de la Luna 14, 28004 Madrid', 'address', 'Calle de la Luna 14, 28004 Madrid'],
    ['Fecha de nacimiento: 14 de mayo de 1990', 'dob', '14 de mayo de 1990'],
    ['DNI: 12345678Z', 'national_id', '12345678Z'],
    ['Date de naissance : 03/05/1988', 'dob', '03/05/1988'],
    ['geboren am 03.05.1988', 'dob', '03.05.1988'],
    ['Anschrift: Lindenweg 7, 50667 Köln', 'address', 'Lindenweg 7, 50667 Köln'],
    ['Bank HDFC Bank', 'company', 'HDFC Bank'],
    ['between Eleanor Whitcombe and Harrowgate Logistics Ltd', 'company', 'Harrowgate Logistics Ltd'],
    ['supplied by Marks and Spencer plc', 'company', 'Marks and Spencer plc'],
  ])('%s', (text, category, value) => {
    expect(found(text)).toContainEqual([category, value]);
  });
  it('needs a colon after a European label', () => {
    expect(found('El nombre Comercial del producto')).toEqual([]);
  });
});
