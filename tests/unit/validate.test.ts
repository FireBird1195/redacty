import { describe, expect, it } from 'vitest';
import { hasPdfHeader, validateFileSize, validatePdfBytes } from '../../src/pdf/validate';
import { LoadError } from '../../src/types/pdf';

const enc = (s: string) => new TextEncoder().encode(s);

function kindOf(fn: () => void): string | undefined {
  try {
    fn();
    return undefined;
  } catch (e) {
    return (e as LoadError).kind;
  }
}

describe('PDF signature check', () => {
  it('accepts a header at the start', () => expect(hasPdfHeader(enc('%PDF-1.7\n...'))).toBe(true));
  it('accepts a header after a few junk bytes (real-world generators)', () =>
    expect(hasPdfHeader(enc('\r\n  %PDF-1.4'))).toBe(true));
  it('rejects a header beyond the first 1024 bytes', () =>
    expect(hasPdfHeader(enc(' '.repeat(1100) + '%PDF-1.4'))).toBe(false));
  it('rejects other formats', () => {
    expect(hasPdfHeader(enc('PK\u0003\u0004 word document'))).toBe(false);
    expect(hasPdfHeader(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(false); // JPEG
    expect(hasPdfHeader(enc('%PDF'))).toBe(false); // truncated
  });
});

describe('validation errors', () => {
  it('empty file', () => expect(kindOf(() => validatePdfBytes(new Uint8Array()))).toBe('empty-file'));
  it('too large', () => expect(kindOf(() => validatePdfBytes(enc('%PDF-1.7 abc'), 5))).toBe('too-large'));
  it('not a PDF', () => expect(kindOf(() => validatePdfBytes(enc('hello')))).toBe('not-pdf'));
  it('valid', () => expect(kindOf(() => validatePdfBytes(enc('%PDF-1.7 abc')))).toBeUndefined());
  it('rejects oversize files before reading them', () => {
    expect(kindOf(() => validateFileSize(51 * 1024 * 1024))).toBe('too-large');
    expect(kindOf(() => validateFileSize(0))).toBe('empty-file');
    expect(kindOf(() => validateFileSize(1024))).toBeUndefined();
  });
});
