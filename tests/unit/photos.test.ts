import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { outputNames, tidyFileName } from '../../src/export/outputName';
import { AS_IT_IS, cellsOf, dimensions, fromPoints, intoPages, layOut, pagesIn, PAPERS, settle, toPoints, type PageSetup, type Shape } from '../../src/export/pageSetup';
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

const photo = (width: number, height: number): Shape => ({ width, height, photo: true });
const page = (width: number, height: number): Shape => ({ width, height, photo: false });

describe('page setup', () => {
  const { a4 } = PAPERS;
  const setup = (change: Partial<PageSetup>): PageSetup => ({ ...AS_IT_IS, ...change });

  it('puts two photos one above the other on an upright page, side by side on a wide one', () => {
    const [front, back] = cellsOf(a4, 2);
    expect(front.x).toBe(back.x);
    expect(front.y + front.height).toBeLessThan(back.y);
    const [l, r] = cellsOf({ width: a4.height, height: a4.width }, 2);
    expect(l.y).toBe(r.y);
    expect(l.x + l.width).toBeLessThan(r.x);
  });

  it('keeps every photo inside the margins, whole and in shape', () => {
    for (const paper of ['a4', 'letter', 'legal', 'a5', 'a6', 'photo', 'a3', 'tabloid'] as const)
      for (const direction of ['portrait', 'landscape'] as const)
        for (const perPage of [1, 2, 4, 6, 9] as const)
          for (const aspect of [0.4, 1, 1.6, 5]) {
            const [sheet] = layOut(Array.from({ length: perPage }, () => photo(aspect * 500, 500)), setup({ paper, direction, perPage, margins: 'normal' }));
            expect(sheet.width > sheet.height).toBe(direction === 'landscape');
            expect(sheet.places).toHaveLength(perPage);
            for (const at of sheet.places) {
              expect(at.width / at.height).toBeCloseTo(aspect);
              expect(at.x).toBeGreaterThanOrEqual(35.99);
              expect(at.y).toBeGreaterThanOrEqual(35.99);
              expect(at.x + at.width).toBeLessThanOrEqual(sheet.width - 35.99);
              expect(at.y + at.height).toBeLessThanOrEqual(sheet.height - 35.99);
            }
          }
  });

  it('keeps every page its own size when asked, and turns each sheet to suit what is on it', () => {
    const mix = [page(612, 792), photo(400, 300), page(1000, 500)];
    const same = layOut(mix, AS_IT_IS);
    expect(same.map((s) => [s.width, s.height])).toEqual([[612, 792], [400, 300], [1000, 500]]);
    const auto = layOut(mix, setup({ paper: 'a4' }));
    expect(auto.map((s) => s.width > s.height)).toEqual([false, true, true]);
    // No margins unless asked for: it goes to the edges.
    expect(auto[0].places[0].width).toBeCloseTo(a4.width);
  });

  it('splits photos into pages in order', () => {
    expect(intoPages([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('starts with both sides of a card on one page, and one photo a page otherwise', () => {
    const cards = [photo(158, 100), photo(160, 100)];
    expect(settle(cards, {})).toMatchObject({ paper: 'a4', perPage: 2, margins: 'normal' });
    expect(settle([photo(158, 100), photo(70, 100)], {}).perPage).toBe(1);
    expect(settle([...cards, photo(150, 100)], {}).perPage).toBe(1);
    expect(settle([photo(158, 100), page(612, 792)], {})).toMatchObject({ paper: 'same', margins: 'none' });
    // What was chosen wins; several to a page need some room between them and the edge.
    expect(settle(cards, { paper: 'a3', margins: 'none' })).toMatchObject({ paper: 'a3', perPage: 2, margins: 'none' });
    expect(settle([page(612, 792)], { paper: 'a4', perPage: 4 }).margins).toBe('normal');
  });

  it('keeps a page its actual size when asked, and makes it smaller only if it must', () => {
    const at = (shape: Shape, change: Partial<PageSetup>) => layOut([shape], setup({ direction: 'portrait', scale: 'actual', ...change }))[0].places[0];
    const a5 = at(page(419.53, 595.28), { paper: 'a4' });
    expect(a5.width).toBeCloseTo(419.53);
    expect(a5.x).toBeCloseTo((a4.width - 419.53) / 2);
    expect(at(page(841.89, 1190.55), { paper: 'a4' }).width).toBeCloseTo(a4.width, 0);
    expect(at(page(419.53, 595.28), { paper: 'a4', scale: 'fit' }).width).toBeGreaterThan(590);
    // A photo has pixels, not a size on paper.
    expect(at(photo(300, 400), { paper: 'a4' }).width).toBeGreaterThan(300);
  });

  it('puts six and nine to a page in rows that suit the way the page is turned', () => {
    const rows = (perPage: 6 | 9, direction: 'portrait' | 'landscape') => new Set(layOut(Array.from({ length: perPage }, () => page(500, 500)), setup({ paper: 'a4', perPage, direction }))[0].places.map((p) => Math.round(p.y))).size;
    expect([rows(6, 'portrait'), rows(6, 'landscape'), rows(9, 'portrait')]).toEqual([3, 2, 3]);
  });

  it('has each paper the same size in points, millimetres and inches', () => {
    for (const p of Object.values(PAPERS)) {
      expect(fromPoints(p.width, 'mm'), p.name).toBe(p.mm[0]);
      expect(fromPoints(p.height, 'mm'), p.name).toBe(p.mm[1]);
      expect(Math.abs(toPoints(p.in[0], 'in') - p.width), p.name).toBeLessThan(0.5);
      expect(Math.abs(toPoints(p.in[1], 'in') - p.height), p.name).toBeLessThan(0.5);
    }
    expect(dimensions('letter', AS_IT_IS.custom, 'in')).toBe('8.5 × 11 in');
    expect(dimensions('a4', AS_IT_IS.custom, 'mm')).toBe('210 × 297 mm');
  });

  it('reads page ranges the way people type them', () => {
    expect(pagesIn('1-3, 5', 5)).toEqual([0, 1, 2, 4]);
    expect(pagesIn(' 5 ; 2 to 3, 3 ', 5)).toEqual([1, 2, 4]);
    for (const bad of ['', '0', '6', '4-2', '1-', 'x', '1.5']) expect(pagesIn(bad, 5), bad).toBeNull();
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
