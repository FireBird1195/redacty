import { describe, expect, it } from 'vitest';
import { aadhaarValid, luhnValid, verhoeffValid } from '../../src/detect/validators';

describe('Luhn (card numbers)', () => {
  it('accepts well-known test card numbers', () => {
    for (const n of ['4111 1111 1111 1111', '5555-5555-5555-4444', '378282246310005', '6011111111111117']) {
      expect(luhnValid(n), n).toBe(true);
    }
  });
  it('rejects a single changed digit', () => expect(luhnValid('4111 1111 1111 1112')).toBe(false));
  it('rejects short numbers', () => expect(luhnValid('0')).toBe(false));
});

describe('Verhoeff (Aadhaar)', () => {
  it('validates check digits', () => {
    expect(verhoeffValid('2363')).toBe(true); // textbook example: 236 + check digit 3
    expect(verhoeffValid('2364')).toBe(false);
  });
  it('catches swapped adjacent digits (what Verhoeff is designed for)', () => {
    expect(aadhaarValid('2345 6789 0124')).toBe(true);
    expect(aadhaarValid('2345 6798 0124')).toBe(false);
  });
  it('rejects numbers starting with 0 or 1, wrong lengths, and placeholders', () => {
    expect(aadhaarValid('1234 5678 9012')).toBe(false);
    expect(aadhaarValid('2345 6789 012')).toBe(false);
    expect(aadhaarValid('2222 2222 2222')).toBe(false);
  });
});
