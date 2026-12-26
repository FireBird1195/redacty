import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { outputNames, tidyFileName } from '../../src/export/outputName';
import { cellsOf, fitIn, intoPages, paperSize, usualSetup, type PageSetup } from '../../src/export/pageSetup';
import { extraParts, onlyPicture, partsOf } from '../../src/export/pictureBytes';

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));

describe('what a photo file holds besides the picture', () => {
  const jpg = fixture('25-card-photo-sideways.jpg');
  const png = fixture('27-payslip-screenshot.png');

  it("finds a camera's details in a JPG, and drops them without touching the picture", () => {
    expect(extraParts(jpg, 'jpg')).toContain('APP1');
    const clean = onlyPicture(jpg, 'jpg');
    expect(extraParts(clean, 'jpg')).toEqual([]);
    expect(new TextDecoder('latin1').decode(clean)).not.toMatch(/Exif|FAKECAM/);
    const pixels = (b: Uint8Array) => partsOf(b, 'jpg').filter((p) => p.name === 'picture').map((p) => p.end - p.start);
    expect(pixels(clean)).toEqual(pixels(jpg));
  });

  it('finds and drops comments, and anything stuck on the end', () => {
    const comment = join(new Uint8Array([0xff, 0xfe, 0, 8]), text('secret'));
    const dirty = join(jpg.subarray(0, 2), comment, onlyPicture(jpg, 'jpg').subarray(2), text('PK hidden zip'));
    expect(extraParts(dirty, 'jpg')).toEqual(['comment', 'after the end']);
    expect(extraParts(onlyPicture(dirty, 'jpg'), 'jpg')).toEqual([]);
  });

  it('does the same for PNG', () => {
    const chunk = join(new Uint8Array([0, 0, 0, 6]), text('tEXtsecret'), new Uint8Array(4));
    const clean = onlyPicture(png, 'png');
    const dirty = join(clean.subarray(0, 33), chunk, clean.subarray(33), text('more'));
    expect(extraParts(dirty, 'png')).toEqual(['tEXt', 'after the end']);
    expect(onlyPicture(dirty, 'png')).toEqual(clean);
  });

  it('refuses a damaged file rather than guessing', () => {
    expect(() => extraParts(jpg.subarray(0, 400), 'jpg')).toThrow();
    expect(() => extraParts(png.subarray(0, 400), 'png')).toThrow();
    expect(() => extraParts(png, 'jpg')).toThrow();
  });
});

describe('page setup for photos in one PDF', () => {
  const setup = (perPage: PageSetup['perPage'], landscape = false): PageSetup => ({ paper: 'a4', landscape, perPage });

  it('puts two photos one above the other on an upright page, side by side on a wide one', () => {
    const [front, back] = cellsOf(setup(2));
    expect(front.x).toBe(back.x);
    expect(front.y + front.height).toBeLessThan(back.y);
    const [l, r] = cellsOf(setup(2, true));
    expect(l.y).toBe(r.y);
    expect(l.x + l.width).toBeLessThan(r.x);
  });

  it('keeps every photo inside the margins, whole and in shape', () => {
    for (const paper of ['a4', 'letter'] as const)
      for (const landscape of [false, true])
        for (const perPage of [1, 2, 4] as const) {
          const s = { paper, landscape, perPage };
          const page = paperSize(s);
          expect(page.width > page.height).toBe(landscape);
          expect(cellsOf(s)).toHaveLength(perPage);
          for (const cell of cellsOf(s))
            for (const aspect of [0.4, 1, 1.6, 5]) {
              const at = fitIn(cell, aspect);
              expect(at.width / at.height).toBeCloseTo(aspect);
              expect(at.x).toBeGreaterThanOrEqual(35.99);
              expect(at.y).toBeGreaterThanOrEqual(35.99);
              expect(at.x + at.width).toBeLessThanOrEqual(page.width - 35.99);
              expect(at.y + at.height).toBeLessThanOrEqual(page.height - 35.99);
            }
        }
  });

  it('splits photos into pages in order', () => {
    expect(intoPages([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('starts with both sides of a card on one page, and one photo a page otherwise', () => {
    expect(usualSetup([1.58, 1.6]).perPage).toBe(2);
    expect(usualSetup([1.58, 0.7]).perPage).toBe(1);
    expect(usualSetup([1.58, 1.6, 1.5]).perPage).toBe(1);
    expect(usualSetup([1.58, 1.6])).toMatchObject({ paper: 'a4', landscape: false });
  });
});

describe('names for photos', () => {
  it('end in what the file is', () => {
    expect(tidyFileName('my card.pdf', 'jpg')).toBe('my card.jpg');
    expect(tidyFileName('my card.JPEG', 'png')).toBe('my card.png');
    expect(tidyFileName('card.jpg')).toBe('card.pdf');
    expect(tidyFileName('', 'jpg')).toBe('redacted-photo.jpg');
    const files = [{ number: 1, name: 'a.pdf' }, { number: 2, name: 'b.heic', photo: 'jpg' as const }, { number: 3, name: 'c.png', photo: 'png' as const }];
    expect(outputNames(files)).toEqual(['redacted-01.pdf', 'redacted-02.jpg', 'redacted-03.png']);
    expect(outputNames(files, true)).toEqual(['a-redacted.pdf', 'b-redacted.jpg', 'c-redacted.png']);
    expect(outputNames(files, false, true)).toEqual(['redacted-01.pdf', 'redacted-02.pdf', 'redacted-03.pdf']);
  });
});
