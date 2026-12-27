import { describe, expect, it } from 'vitest';
import { foldHindi, findHindiNames, hindiNameScores } from '../../src/detect/hindiNames';
import heldout from '../scorecard/heldout-hindi-names.json';
import vectors from './hindiNames.vectors.json';

// Every name here is invented.
const names = (text: string) => findHindiNames(text).map((h) => [h.how, text.slice(h.start, h.end)]);

describe('the Hindi name model', () => {
  it('gives the same scores as the training script', () => {
    for (const [line, expected] of Object.entries(vectors)) {
      const words = line.split(' ').map((w) => (/^[\u0900-\u0963\u0970-\u097f]+$/.test(w) ? foldHindi(w) : null));
      const scores = hindiNameScores(words).filter((_, i) => words[i] !== null);
      expect(scores.length).toBe(expected.length);
      scores.forEach((s, i) => expect(s).toBeCloseTo(expected[i], 3));
    }
  });

  it('knows names it was never trained on', () => {
    // First names and surnames kept out of training, paired at random (but always the same way).
    const { given, surnames } = heldout;
    const found = given.filter((g, i) => findHindiNames(`${g} ${surnames[(i * 7) % surnames.length]}`).length > 0).length;
    expect(found / given.length).toBeGreaterThan(0.7);
  });
});

describe('Hindi names', () => {
  it.each([
    ['आवेदक का नाम: सुनीता शर्मा', 'label', 'सुनीता शर्मा'],
    ['पिता का नाम\nरमेश चंद्र यादव\nपता', 'label', 'रमेश चंद्र यादव'],
    ['नाम / Name: कविता दुबे', 'label', 'कविता दुबे'],
    ['निर्वाचक का नाम : रमेश . श्रीवास्तव', 'label', 'रमेश . श्रीवास्तव'],
    ['नाम: एस. के. शर्मा', 'label', 'एस. के. शर्मा'],
    ['प्रमाणित किया जाता है कि श्री लोकेश त्रिपाठी इस ग्राम के निवासी हैं', 'title', 'लोकेश त्रिपाठी'],
    ['डॉ. कमला मिश्रा', 'title', 'कमला मिश्रा'],
    ['To\nत्रिलोक सिंह\nHouse 88', 'model', 'त्रिलोक सिंह'],
  ])('%s', (text, how, name) => {
    expect(names(text)).toContainEqual([how, name]);
  });

  it.each([
    'भारत सरकार',
    'भारतीय विशिष्ट पहचान प्राधिकरण',
    'मेरा आधार, मेरी पहचान',
    'निवास प्रमाण पत्र',
    'खाता खोलने का आवेदन पत्र',
    'नामांकन क्रम / Enrollment No.',
    'बैंक का नाम',
    'मैं घोषणा करता हूं कि ऊपर दी गई जानकारी सही है।',
    'यह प्रमाण पत्र आवेदक के अनुरोध पर जारी किया गया है।',
    'महात्मा गांधी मार्ग',
  ])('leaves alone: %s', (text) => {
    expect(names(text)).toEqual([]);
  });
});
