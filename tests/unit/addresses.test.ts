import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { isPlaceName, isRealPin, placeForPin } from '../../src/detect/pincodes';

// Streets, flats and people here are made up. PIN codes and towns are real
// public post office data (they identify an area, not anyone).
const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text, m.rule.evidence ?? '']);
const addresses = (text: string) => findMatches(text).filter((m) => m.rule.category === 'address').map((m) => m.text);

describe('PIN code list', () => {
  it('knows real PIN codes and not made-up ones', () => {
    expect(isRealPin('411038')).toBe(true);
    expect(isRealPin('560 034')).toBe(true);
    expect(isRealPin('110001')).toBe(true);
    expect(isRealPin('999999')).toBe(false);
    expect(isRealPin('012345')).toBe(false);
    expect(isRealPin('41103')).toBe(false);
  });
  it('matches a PIN code to its own town, district or state only', () => {
    expect(placeForPin('411038', 'Kothrud, Pune')).toBe('kothrud');
    expect(placeForPin('411038', 'Maharashtra')).toBe('maharashtra');
    expect(placeForPin('560034', 'Koramangala, Bangalore')).not.toBeNull();
    expect(placeForPin('400703', 'Vashi, Navi Mumbai')).not.toBeNull();
    expect(placeForPin('411038', 'Chennai, Tamil Nadu')).toBeNull();
    expect(placeForPin('560034', 'Pune')).toBeNull();
  });
  it('knows place names', () => {
    expect(isPlaceName('Navi Mumbai')).toBe(true);
    expect(isPlaceName('Koramangala')).toBe(true);
    expect(isPlaceName('Rohan Mehta')).toBe(false);
  });
});

describe('addresses with no label', () => {
  it('finds a whole address block above a real PIN code', () => {
    const text = 'To,\nRohan Testuser\nFlat 12, Sai Residency,\nLane 4, Kothrud,\nPune, Maharashtra 411038\n\nDear Sir,';
    expect(found(text)).toContainEqual(['address', 'Flat 12, Sai Residency,\nLane 4, Kothrud,\nPune, Maharashtra 411038', 'PIN code matches the town']);
    // The name line and "To," are not part of it.
    expect(addresses(text).join()).not.toMatch(/To,|Rohan/);
  });
  it('finds a one-line address with the town next to the PIN code', () => {
    expect(addresses('Deliver at 45/2, Example Lane, Koramangala, Bengaluru 560034 before noon')).toEqual(['45/2, Example Lane, Koramangala, Bengaluru 560034']);
    expect(addresses('Kothrud, Pune-411038')).toEqual(['Kothrud, Pune-411038']);
    expect(addresses('Vashi, Navi Mumbai 400 703')).toEqual(['Vashi, Navi Mumbai 400 703']);
  });
  it('takes address words instead of a town', () => {
    expect(found('Plot 7, Example Nagar 411038')).toEqual([['address', 'Plot 7, Example Nagar 411038', 'Real PIN code in an address']]);
  });
  it('takes in an "Address" label line above, without the label', () => {
    expect(addresses('Address: Flat 9, Example Heights,\nKothrud, Pune 411038')).toEqual(['Flat 9, Example Heights,\nKothrud, Pune 411038']);
  });
  it('keeps to its own column in a two-column form', () => {
    const text = 'Flat 12, Sai Residency,\tDate: 01/12/2026\nKothrud, Pune 411038\tInvoice no: 4521';
    // (A comma at the end of a line is left out of the box.)
    expect(addresses(text)).toEqual(['Flat 12, Sai Residency', 'Kothrud, Pune 411038']);
  });
  it('ignores six-digit numbers that are not PIN codes', () => {
    // Not a real PIN code, even with a town.
    expect(addresses('Kothrud, Pune 999999')).toEqual([]);
    // A real PIN code with nothing address-like around it.
    expect(addresses('Batch 411038 passed inspection')).toEqual([]);
    expect(addresses('411038')).toEqual([]);
    // Labelled as something else.
    expect(addresses('Order no 411038, Pune warehouse')).toEqual([]);
    expect(addresses('Invoice: 560034 Bengaluru')).toEqual([]);
    expect(addresses('Amount Rs 411038 paid in Pune')).toEqual([]);
    // Amounts and longer numbers.
    expect(addresses('Total 4,11,038 Pune')).toEqual([]);
    expect(addresses('Pune 411038.50')).toEqual([]);
    expect(addresses('Call 020 411038 Pune')).toEqual([]);
    // The town of another state.
    expect(addresses('Chennai 411038')).toEqual([]);
  });
  it('takes only the last clause of running text', () => {
    const text =
      'The parties met on Monday and agreed every term written in this deed, which was signed by both of them in the presence of two witnesses at 12 Example Road, Pune 411001.';
    expect(addresses(text)).toEqual(['12 Example Road, Pune 411001']);
  });
});

describe('labelled PIN codes', () => {
  it('says when a labelled PIN code is a real one', () => {
    expect(found('PIN Code: 560001')).toEqual([['address', '560001', 'Real PIN code']]);
    expect(found('PIN Code: 999999')).toEqual([['address', '999999', '']]);
  });
});
