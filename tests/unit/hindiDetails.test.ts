import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { buildPageText, needsPictureReading } from '../../src/detect/normalize';
import type { TextRun } from '../../src/pdf/text';

// Every detail here is invented.
const found = (text: string, ocr = false) => findMatches(text, { ocr }).map((m) => [m.rule.category, m.text.replace(/\s*\n\s*/g, ' ')]);
const run = (str: string): TextRun => ({ str, size: 10, hasEOL: true, box: { left: 0, right: 100, bottom: 0, top: 10 } });

describe('details next to Hindi labels', () => {
  it.each([
    ['जन्म तिथि: 17/07/1972', 'dob', '17/07/1972'],
    ['जन्म वर्ष / Year of Birth : 1985', 'dob', '1985'],
    ['खाता संख्या: 584767917567', 'account_id', '584767917567'],
    ['पता: मकान 107, नेहरू मार्ग, लखनऊ, उत्तर प्रदेश 226010', 'address', 'मकान 107, नेहरू मार्ग, लखनऊ, उत्तर प्रदेश 226010'],
    ['निवासी मकान 291, गांधी नगर, इंदौर,\nमध्य प्रदेश 452001, इस तहसील', 'address', 'मकान 291, गांधी नगर, इंदौर, मध्य प्रदेश 452001'],
    ['नामांकन क्रम / Enrollment No.: 1234/56789/01234', 'account_id', '1234/56789/01234'],
  ])('%s', (text, category, value) => {
    expect(found(text)).toContainEqual([category, value]);
  });

  it('does not take a sentence for an address', () => {
    expect(found('हमें पता चला कि बैठक कल होगी।')).toEqual([]);
  });

  it('reads Hindi digits', () => {
    expect(buildPageText([run('जन्म तिथि: १७/०७/१९७२')]).text).toContain('17/07/1972');
  });
});

describe('the back of an ID card, Hindi and English side by side', () => {
  it('hides both addresses', () => {
    const text = 'पता:\nAddress:\nअनिल दुबे, मकान 130, नेहरू मार्ग, भोपाल,\tS/O Anil Dubey, House 130, Nehru\nमध्य प्रदेश 462016\nMarg, Bhopal, Madhya Pradesh\n462016\n';
    const hidden = found(text, true).map(([, v]) => v).join(' | ');
    for (const part of ['मकान 130, नेहरू मार्ग, भोपाल', 'मध्य प्रदेश 462016', 'House 130, Nehru', 'Marg, Bhopal, Madhya Pradesh']) expect(hidden).toContain(part);
  });
});

describe('text read from a picture, with misread characters', () => {
  it.each([
    ['C/OManoj Sharma,', 'name', 'Manoj Sharma'],
    ['c/OjJagdish Nishad,', 'name', 'Jagdish Nishad'],
    ['Your Aadhaar No.\n5391 445 01 564', 'aadhaar', '5391 445 01 564'],
    ['आधार संख्या: 2868 3542 5631', 'aadhaar', '2868 3542 5631'],
    ['खाता खोलने का आवेदन पत्र\nपिता का नाम\nशबाना अंसारी\nfafer\n03/05/1978\n', 'dob', '03/05/1978'],
  ])('%s', (text, category, value) => {
    expect(found(text, true)).toContainEqual([category, value]);
  });

  it('trusts none of that in real text', () => {
    expect(found('Your Aadhaar No.\n5391 445 01 564').filter(([c]) => c === 'aadhaar')).toEqual([]);
  });
});

describe('pages whose text needs reading as a picture too', () => {
  it.each([
    ['Hindi', 'यह प्रमाण पत्र जारी किया गया है', true],
    ['letters the file does not explain', `${'\ue012\ue013\ue014'.repeat(6)} 12/11/2026`, true],
    ['an old Hindi font', 'vkosnd dk uke % lquhrk \'kekZ firk dk uke irk', true],
    ['English', 'Invoice 114 for Harrowgate Logistics Ltd, due in 14 days', false],
    ['English with bullets from a symbol font', '\uf0b7 First point\n\uf0b7 Second point\n\uf0b7 Third point', false],
  ])('%s', (_label, text, expected) => {
    expect(needsPictureReading(text.split('\n').map(run))).toBe(expected);
  });
});
