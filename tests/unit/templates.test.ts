import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';

const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text]);

describe('Fields on payslips, bank letters and ID cards', () => {
  it('finds PF, ESIC and pension numbers only when they are labelled as numbers', () => {
    expect(found('PF No: MH/BAN/0012345/000/0012345')).toEqual([['account_id', 'MH/BAN/0012345/000/0012345']]);
    expect(found('ESIC No. 3100123456')).toEqual([['account_id', '3100123456']]);
    expect(found('PPO 123456789012')).toEqual([['account_id', '123456789012']]);
    // A payslip row: PF followed by an amount is not a number to hide.
    expect(found('PF 9120')).toEqual([]);
    expect(found('Provident fund 9,120')).toEqual([]);
  });

  it('finds an Aadhaar Virtual ID next to its label', () => {
    expect(found('VID : 9123 4567 8901 2345')).toEqual([['aadhaar', '9123 4567 8901 2345']]);
  });

  it('finds the relative named on an Aadhaar address line (S/O, D/O, W/O, C/O) and nominees', () => {
    expect(found('S/O: Suresh Mehta, 12 Lake View, Pune')).toContainEqual(['name', 'Suresh Mehta']);
    expect(found('W/O Kavya Testuser')).toContainEqual(['name', 'Kavya Testuser']);
    expect(found('Nominee: Asha Testuser')).toContainEqual(['name', 'Asha Testuser']);
  });
});
