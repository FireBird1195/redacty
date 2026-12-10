import { describe, expect, it } from 'vitest';
import { maskValue } from '../../src/ui/mask';

describe('maskValue', () => {
  it('keeps the shape and a few characters', () => {
    expect(maskValue('ABCPT1234Q', 'pan')).toBe('ABC•••••4Q');
    expect(maskValue('2345 6789 0124', 'aadhaar')).toBe('234• •••• ••24');
    expect(maskValue('asha.testuser@example.com', 'email')).toBe('ash•.••••••••@•••••••.•om');
  });
  it('shows only the first letter of names and addresses', () => {
    expect(maskValue('Asha Testuser', 'name')).toBe('A••• ••••••••');
  });
  it('masks what a code contains but keeps its kind', () => {
    expect(maskValue('QR code: Asha|ABCPT1234Q', 'barcode')).toBe('QR code: Ash•|••••••••4Q');
  });
  it('short values keep only their ends', () => {
    expect(maskValue('14/08/95', 'dob')).toBe('1•/••/•5');
  });
});
