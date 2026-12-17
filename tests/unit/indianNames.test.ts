import { describe, expect, it } from 'vitest';
import { findIndianNames } from '../../src/detect/indianNames';
import { findMatches } from '../../src/detect/match';

const names = (text: string) => findIndianNames(text).map((h) => text.slice(h.start, h.end));

describe('Indian names without a label', () => {
  it('finds names from many regions and communities, in Title Case or capitals', () => {
    expect(names('Paid to Rohan Mehta on Monday')).toEqual(['Rohan Mehta']);
    expect(names('PAYEE: ROHAN SURESH MEHTA')).toEqual(['ROHAN SURESH MEHTA']);
    expect(names('Witness Gurpreet Kaur and Mohammed Irfan Shaikh')).toEqual(['Gurpreet Kaur', 'Mohammed Irfan Shaikh']);
    expect(names('Prepared by Sourav Ganguly; checked by Lakshmi Iyer')).toEqual(['Sourav Ganguly', 'Lakshmi Iyer']);
    expect(names('Kindly contact Sneha Kulkarni or Arjun Reddy.')).toEqual(['Sneha Kulkarni', 'Arjun Reddy']);
    expect(names('Ms Anjali Deshpande\nMr Joseph Varghese')).toEqual(['Anjali Deshpande', 'Joseph Varghese']);
  });

  it('handles initials, as South Indian names often have them', () => {
    expect(names('Approved: R. Venkatesh')).toEqual(['R. Venkatesh']);
    expect(names('K S Ramesh signed it')).toEqual(['K S Ramesh']);
    expect(names('Ramesh K. was present')).toEqual(['Ramesh K.']);
  });

  it('leaves places, shops and companies named after people alone', () => {
    expect(names('Flat 4, Gandhi Nagar, near Patel Road')).toEqual([]);
    expect(names('Kiran Kumar Motors Pvt Ltd')).toEqual([]);
    expect(names('Sharma Tea Stall')).toEqual([]);
    expect(names('Asha Kiran Hospital')).toEqual([]);
  });

  it('needs at least one first name, and words on one line', () => {
    expect(names('Mehta Patel')).toEqual([]);
    expect(names('Rohan\nMehta')).toEqual([]);
    expect(names('rohan mehta')).toEqual([]);
    expect(names('A Sharma')).toEqual([]);
    expect(names('Rohan')).toEqual([]);
  });

  it('backs up the list with the name model for words it lacks, and says so', () => {
    const hits = (t: string) => findIndianNames(t).map((h) => [t.slice(h.start, h.end), h.byModel]);
    expect(hits('Met Arjun Chellamuthu today')).toEqual([['Arjun Chellamuthu', true]]);
    expect(hits('Met Bhumika Sharma today')).toEqual([['Bhumika Sharma', true]]);
    expect(hits('Met Rohan Mehta today')).toEqual([['Rohan Mehta', false]]);
    // ("Signed: ..." is now found by its label, so the name stands alone here.)
    const m = findMatches('Then Arjun Chellamuthu spoke');
    expect(m.map((x) => [x.text, x.rule.evidence])).toEqual([['Arjun Chellamuthu', 'Looks like an Indian name']]);
  });

  it('does not take places, firms or headings for names, even with the model', () => {
    for (const t of ['Rohan Infotech Pvt', 'Bajaj Finserv branch', 'near Navi Mumbai', 'Annual Maintenance Charges', 'Andheri East station', 'Koramangala Block', 'Pimpri Chinchwad', 'Salt Lake City', 'Jubilee Hills', 'Rahul Sports Club', 'Tata Motors', 'Hinjewadi Phase 2']) {
      expect(names(t), t).toEqual([]);
    }
  });

  it('is a suggestion with its own reason, and a labelled name still wins', () => {
    const m = findMatches('Employee name: Rohan Mehta\nReviewed with Priya Nair');
    expect(m.map((x) => [x.text, x.rule.category, x.rule.evidence ?? null])).toEqual([
      ['Rohan Mehta', 'name', null],
      ['Priya Nair', 'name', 'Common Indian name'],
    ]);
  });
});
