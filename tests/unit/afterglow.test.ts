import { describe, expect, it } from 'vitest';
import { markChanges, type Mark } from '../../src/ui/afterglow';

const mark = (kind: Mark['kind'], id: string, x = 0.1): Mark => ({ id, kind, rects: [{ x, y: 0.1, width: 0.2, height: 0.03 }] });
const ids = (list: Mark[]) => list.map((m) => `${m.kind}:${m.id}`);

describe('what changed on a page', () => {
  it('a suggestion that is redacted leaves, and its box comes', () => {
    const { left, came } = markChanges([mark('suggestion', 'a'), mark('suggestion', 'b')], [mark('suggestion', 'b'), mark('box', 'x')]);
    expect(ids(left)).toEqual(['suggestion:a']);
    expect(ids(came)).toEqual(['box:x']);
  });
  it('moving or resizing a box is neither', () => {
    expect(markChanges([mark('box', 'x', 0.1)], [mark('box', 'x', 0.6)])).toEqual({ left: [], came: [] });
  });
  it('clearing leaves a trace for every box, where it was', () => {
    const { left } = markChanges([mark('box', 'x', 0.1), mark('box', 'y', 0.6)], []);
    expect(left.map((m) => m.rects[0].x)).toEqual([0.1, 0.6]);
  });
  it('a box and a suggestion with the same id are different things', () => {
    const { left, came } = markChanges([mark('suggestion', 'a')], [mark('box', 'a')]);
    expect([ids(left), ids(came)]).toEqual([['suggestion:a'], ['box:a']]);
  });
});
