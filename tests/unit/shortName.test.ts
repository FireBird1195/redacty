import { describe, expect, it } from 'vitest';
import { shortName } from '../../src/ui/files/shortName';

describe('shortName', () => {
  it('leaves short names alone, without the extension', () => {
    expect(shortName('Payslip.pdf')).toBe('Payslip');
    expect(shortName('.pdf')).toBe('.pdf');
  });
  it('keeps both ends, so names that start the same can be told apart', () => {
    expect(shortName('IMG_20261227_0041.jpg')).not.toBe(shortName('IMG_20261227_0042.jpg'));
    expect(shortName('IMG_20261227_0042.jpg')).toBe('IMG_202…0042');
  });
  it('never cuts a letter in half', () => {
    expect([...shortName('👍'.repeat(30))].length).toBeLessThanOrEqual(12);
  });
});
