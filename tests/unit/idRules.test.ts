import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { gstinValid, ibanValid } from '../../src/detect/validators';

const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text]);

describe('checksums', () => {
  it('GSTIN check character', () => {
    expect(gstinValid('27ABCPT1234Q1Z9')).toBe(true);
    expect(gstinValid('27AAPFU0939F1ZV')).toBe(true); // widely published sample
    expect(gstinValid('27ABCPT1234Q1Z8')).toBe(false);
    expect(gstinValid('45ABCPT1234Q1Z9')).toBe(false); // no state 45
  });
  it('IBAN mod 97', () => {
    expect(ibanValid('GB82 WEST 1234 5698 7654 32')).toBe(true); // ISO example
    expect(ibanValid('GB82 WEST 1234 5698 7654 33')).toBe(false);
  });
});

describe('demat and investment IDs (like a CAS statement)', () => {
  it('finds DP IDs and client IDs next to their labels, not the labels', () => {
    const text = 'NSDL Demat Account SBICAP SECURITIES LIMITED\nDP ID:IN300000 Client ID:12345678\nDP ID:12000000 Client ID:87654321';
    expect(found(text)).toEqual([
      // The broker is a company, now suggested too; "NSDL Demat Account" is a heading, not part of it.
      ['company', 'SBICAP SECURITIES LIMITED'],
      ['demat', 'IN300000'],
      ['demat', '12345678'],
      ['demat', '12000000'],
      ['demat', '87654321'],
    ]);
  });
  it('finds full NSDL and CDSL account numbers, and a CDSL BO ID is not mistaken for a card', () => {
    expect(found('A/c IN30000012345678')).toEqual([['demat', 'IN30000012345678']]);
    expect(found('BO 1208000012345678')).toEqual([['demat', '1208000012345678']]);
  });
  it('finds a partly hidden PAN', () => {
    expect(found('In the Single Name of ASHA TESTUSER. [HBXXXXXX6H]')).toContainEqual(['masked_id', 'HBXXXXXX6H']);
    expect(found('Card ending ****1234')).toContainEqual(['masked_id', '****1234']);
  });
  it('ignores labels with no number after them', () => {
    expect(found('Account Type    Account Details\nMutual Fund Folios 1 Folios')).toEqual([]);
  });
});

describe('labelled account numbers', () => {
  it.each([
    ['Account No: 012345678901', '012345678901'],
    ['A/c No. 50100123456789', '50100123456789'],
    ['Folio No: 1234567/89', '1234567/89'],
    ['Policy Number 0012345678', '0012345678'],
    ['UAN: 100123456789', '100123456789'],
    ['Customer ID 87654321', '87654321'],
    ['Employee ID: EMP00421', 'EMP00421'],
  ])('%s', (text, value) => {
    expect(found(text)).toEqual([['account_id', value]]);
  });
});

describe('government IDs', () => {
  it('GSTIN wins over the PAN inside it', () => {
    expect(found('GSTIN: 27ABCPT1234Q1Z9')).toEqual([['gstin', '27ABCPT1234Q1Z9']]);
  });
  it('passport, voter ID, driving licence, vehicle, ABHA', () => {
    expect(found('Passport A1234567')).toEqual([['passport', 'A1234567']]);
    expect(found('EPIC ABC1234567')).toEqual([['voter_id', 'ABC1234567']]);
    expect(found('DL MH03 2008 0012345')).toEqual([['driving_licence', 'MH03 2008 0012345']]);
    expect(found('Vehicle KA 01 AB 1234')).toEqual([['vehicle', 'KA 01 AB 1234']]);
    expect(found('ABHA 12-3456-7890-1234')).toEqual([['abha', '12-3456-7890-1234']]);
  });
  it('rejects passport-like codes with a Q, X or Z first', () => {
    expect(found('Ref Q1234567')).toEqual([]);
  });
});

describe('payments and contact', () => {
  it('UPI IDs, but not emails', () => {
    expect(found('Pay to asha.testuser@okexample')).toEqual([['upi', 'asha.testuser@okexample']]);
    expect(found('asha.testuser@example.com')).toEqual([['email', 'asha.testuser@example.com']]);
  });
  it('IFSC branch codes', () => {
    expect(found('IFSC: BHRS0000412')).toEqual([['ifsc', 'BHRS0000412']]);
    expect(found('Branch code HDFC0CAGSBK')).toEqual([['ifsc', 'HDFC0CAGSBK']]);
    expect(found('Ref ABCD1234567')).toEqual([]);
  });
  it('IBAN with checksum', () => {
    expect(found('IBAN GB82 WEST 1234 5698 7654 32')).toEqual([['iban', 'GB82 WEST 1234 5698 7654 32']]);
  });
});

describe('addresses', () => {
  it('takes the text after an Address label, and labelled PIN codes', () => {
    expect(found('Address: 12, MG Road, Pune 411001')).toEqual([['address', '12, MG Road, Pune 411001']]);
    expect(found('Address\nFlat 4B, Example Towers, Bengaluru')).toEqual([['address', 'Flat 4B, Example Towers, Bengaluru']]);
    expect(found('PIN Code: 560001')).toEqual([['address', '560001']]);
  });
});

describe('other long numbers', () => {
  it('catches unlabelled long numbers but not amounts or dates', () => {
    expect(found('Ref 123456789012 dated')).toEqual([['long_number', '123456789012']]);
    expect(found('Total 1,23,45,678.00 on 14/08/2026')).toEqual([]);
  });
});
