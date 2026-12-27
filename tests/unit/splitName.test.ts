import { describe, expect, it } from 'vitest';
import { splitName } from '../../src/ui/files/splitName';

describe('splitName', () => {
  it('leaves short names whole, without the extension', () => {
    expect(splitName('Payslip.pdf')).toEqual(['Payslip', '']);
    expect(splitName('.pdf')).toEqual(['.pdf', '']);
  });
  it('keeps the end apart, so photos numbered in a row can be told apart', () => {
    expect(splitName('IMG_20261227_0042.jpg')).toEqual(['IMG_20261227_', '0042']);
  });
  it('never cuts a letter in half', () => {
    expect(splitName('👍'.repeat(12))[1]).toBe('👍👍👍👍');
  });
});
