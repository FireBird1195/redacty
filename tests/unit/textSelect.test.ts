import { describe, expect, it } from 'vitest';
import { nearestWord, pageWords, selectionRects, wordAt } from '../../src/geometry/textSelect';
import type { TextRun } from '../../src/pdf/text';

// A 600 x 800 pt page. Two lines of body text and a date out on the right of line 1.
const view: [number, number, number, number] = [0, 0, 600, 800];
const run = (str: string, left: number, right: number, baseline: number, hasEOL = false): TextRun => ({
  str,
  box: { left, right, bottom: baseline - 2.5, top: baseline + 10 },
  size: 10,
  hasEOL,
});
const runs: TextRun[] = [
  run('Hand preference study', 100, 210, 700),
  run('2023', 500, 522, 700, true),
  run('Manipal, Karnataka', 100, 190, 685, true),
];
const words = pageWords(runs, view);

describe('text selection', () => {
  it('splits text into words in reading order, numbered by line', () => {
    expect(words.map((w) => w.text)).toEqual(['Hand', 'preference', 'study', '2023', 'Manipal,', 'Karnataka']);
    expect(words.map((w) => w.line)).toEqual([0, 0, 0, 0, 1, 1]);
  });

  it('every word box covers its letters with a margin', () => {
    const hand = words[0].rect;
    // "Hand" starts at x = 100 pt; the box starts a little before it.
    expect(hand.x * 600).toBeLessThan(100);
    // The box covers the full height of the line, top and bottom.
    expect(hand.y * 800).toBeLessThan(800 - 710);
    expect((hand.y + hand.height) * 800).toBeGreaterThan(800 - 697.5);
  });

  it('finds the word under a press, and nothing on empty paper', () => {
    const centre = (i: number) => ({ x: words[i].rect.x + words[i].rect.width / 2, y: words[i].rect.y + words[i].rect.height / 2 });
    expect(wordAt(words, centre(1))).toBe(1);
    expect(wordAt(words, { x: 0.05, y: 0.5 })).toBeNull();
    expect(wordAt(words, { x: 0.6, y: centre(0).y })).toBeNull(); // between the title and the date
  });

  it('a drag past the end of a line reaches the last word on it', () => {
    const y = words[4].rect.y + words[4].rect.height / 2;
    expect(nearestWord(words, { x: 0.9, y })).toBe(5);
  });

  it('gives one box per line, and a separate box for a far-off column', () => {
    const rects = selectionRects(words, 1, 4);
    // "preference study" | "2023" | "Manipal,"
    expect(rects).toHaveLength(3);
    expect(rects[0].x).toBeCloseTo(words[1].rect.x, 9);
    expect(rects[0].x + rects[0].width).toBeCloseTo(words[2].rect.x + words[2].rect.width, 9);
    expect(rects[1]).toEqual(words[3].rect);
    expect(rects[2]).toEqual(words[4].rect);
  });

  it('works dragging backwards too', () => {
    expect(selectionRects(words, 4, 1)).toEqual(selectionRects(words, 1, 4));
  });
});
