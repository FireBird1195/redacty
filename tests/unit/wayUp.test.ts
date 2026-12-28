import { describe, expect, it } from 'vitest';
import { isClearlyBetter, isUnreadable, turnsToTry } from '../../src/ocr/wayUp';

const words = (list: string, confidence: number, tall = false) =>
  list.split(' ').map((text, i) => ({ text, confidence, x0: i * 100, y0: 0, x1: i * 100 + (tall ? 20 : 80), y1: tall ? 80 : 20 }));

const upright = words('Patient name: Harjit Gill Phone 98200 45678', 0.99);
const upsideDown = words('IIIS nIEH :oueu juoned 8L9St 00z86 ouoyd', 0.55);
const sideways = words('I E 1 i - I #', 0.62, true);
/** An upright page in a language the reader doesn't know: nonsense either way up. */
const hindi = words('gitet vraf fef dhl HT4: AeT ftat', 0.48);
const hindiTurned = words('ah eb AS Aejhe BPAhR qtl xx', 0.43);

describe('which way up a scan is', () => {
  it('a page that reads well is never read twice', () => expect(turnsToTry(upright)).toEqual([]));
  it('nonsense in ordinary words: perhaps upside down', () => expect(turnsToTry(upsideDown)).toEqual([180]));
  it('tall words: perhaps on its side, one way or the other', () => expect(turnsToTry(sideways)).toEqual([90, 270]));
  it('nearly empty pages are left alone', () => expect(turnsToTry(words('x y', 0.2))).toEqual([]));
  it('the turned page is used when it clearly reads better', () => {
    expect(isClearlyBetter(upright, upsideDown)).toBe(true);
    expect(isClearlyBetter(upright, sideways)).toBe(true);
  });
  it('a page in another language stays as it is, and is reported as not read', () => {
    expect(turnsToTry(hindi)).toEqual([180]);
    expect(isClearlyBetter(hindiTurned, hindi)).toBe(false);
    expect(isUnreadable(hindi)).toBe(true);
    expect(isUnreadable(upright)).toBe(false);
  });
});
