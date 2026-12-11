import { describe, expect, it } from 'vitest';
import vectors from './nameModel.vectors.json';
import { nameScore } from '../../src/detect/nameModel';

describe('name model', () => {
  it('gives the same scores in the browser code as in the training script', () => {
    for (const [word, expected] of Object.entries(vectors as Record<string, number>)) {
      expect(nameScore(word), word).toBeCloseTo(expected, 4);
    }
  });

  it('scores only plain words', () => {
    expect(nameScore('')).toBe(0);
    expect(nameScore('R.')).toBe(0);
    expect(nameScore('12345')).toBe(0);
    expect(nameScore('नाम')).toBe(0);
  });
});
