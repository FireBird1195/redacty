import { describe, expect, it } from 'vitest';
import { around, findOnPage } from '../../src/geometry/findText';
import type { SelectableWord } from '../../src/geometry/textSelect';

/** Lines of text as words on a page, a tenth of the page per line. */
const page = (...lines: string[]): SelectableWord[] =>
  lines.flatMap((l, line) => l.split(' ').map((text, i) => ({ text, line, rect: { x: 0.05 + i * 0.1, y: line * 0.1, width: 0.09, height: 0.02 } })));

const texts = (words: SelectableWord[], q: string, part?: boolean) => findOnPage(words, q, part).map((f) => f.text);

describe('finding a word everywhere on a page', () => {
  const contract = page('between Eleanor Whitcombe and Harrowgate', 'Logistics. Ms WHITCOMBE’s home, (Whitcombe, E.) and Eleanor', 'Whitcombe agree');

  it('finds a name in any capitals, with its punctuation and with ’s after it', () => {
    expect(texts(contract, 'whitcombe')).toEqual(['Whitcombe', 'WHITCOMBE’s', '(Whitcombe,', 'Whitcombe']);
  });
  it('finds two words across a line break, with a box on each line', () => {
    const found = findOnPage(contract, 'Eleanor Whitcombe');
    expect(found.map((f) => f.text)).toEqual(['Eleanor Whitcombe', 'Eleanor Whitcombe']);
    expect(found.map((f) => f.rects.length)).toEqual([1, 2]);
  });
  it('leaves longer words alone unless asked', () => {
    const p = page('Ann signed the annual plan');
    expect(texts(p, 'ann')).toEqual(['Ann']);
    expect(texts(p, 'ann', true)).toEqual(['Ann', 'annual']);
  });
  it('finds a number however it is spaced, but not inside a longer one', () => {
    const p = page('Account 4417 7025 and 44177025', 'or 4417-7025, not 9944177025');
    expect(texts(p, '44177025')).toEqual(['4417 7025', '44177025', '4417-7025,']);
    expect(texts(p, '4417 7025')).toHaveLength(3);
  });
  it('works for Hindi', () => {
    expect(texts(page('नाम सुनीता शर्मा है', 'सुनीता'), 'सुनीता')).toEqual(['सुनीता', 'सुनीता']);
  });
  it('one letter, or only punctuation, finds nothing', () => {
    expect(texts(contract, 'e')).toEqual([]);
    expect(texts(contract, '(,')).toEqual([]);
  });
  it('gives the words around it', () => {
    const [first] = findOnPage(contract, 'eleanor whitcombe');
    expect(around(contract, first, 2)).toEqual({ before: 'between', after: 'and Harrowgate' });
  });
});
