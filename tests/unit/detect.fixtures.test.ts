/**
 * Detection against the synthetic PDFs, through real PDF.js text extraction.
 * Also checks that each detection's box covers where the text was actually
 * drawn, computed independently from the font metrics used to create the file.
 */
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { scanDocument } from '../../src/detect/scan';
import { openPdf } from '../../src/pdf/load';
import { FAKE } from '../../scripts/fixture-values';

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const AADHAAR = '2345 6789 0124';

async function scan(name: string) {
  const doc = await openPdf(fixture(name), { fileName: name });
  try {
    return await scanDocument(doc.proxy);
  } finally {
    await doc.close();
  }
}

describe('05-fake-pii.pdf: one identifier per line', () => {
  it('finds every planted identifier and none of the decoys', async () => {
    const { candidates, pageText } = await scan('05-fake-pii.pdf');
    expect(pageText).toEqual(['has-text']);
    const got = candidates.map((c) => [c.category, c.matchedText]);
    expect(got).toEqual([
      ['name', FAKE.name],
      ['email', FAKE.email],
      ['pan', FAKE.pan],
      ['aadhaar', AADHAAR],
      ['phone_in', FAKE.phoneIndia],
      ['credit_card', FAKE.creditCard],
      ['ssn_us', FAKE.ssnUs],
    ]);
    // Decoys: invalid card (bad Luhn) and a 12-digit number starting with 1.
    expect(candidates.some((c) => c.matchedText.includes('1112'))).toBe(false);
    expect(candidates.some((c) => c.matchedText.includes('9012'))).toBe(false);
  });

  it('labels evidence honestly', async () => {
    const { candidates } = await scan('05-fake-pii.pdf');
    const level = Object.fromEntries(candidates.map((c) => [c.category, c.validation]));
    expect(level).toMatchObject({
      aadhaar: 'format-and-checksum',
      credit_card: 'format-and-checksum',
      pan: 'format-only',
      email: 'format-only',
    });
  });

  it('each box covers exactly where the identifier was drawn (with margin)', async () => {
    const { candidates } = await scan('05-fake-pii.pdf');
    // Recompute positions from the fixture's own layout: line i at baseline 720 - 22i, x 50.
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const W = 595.28;
    const H = 841.89;
    const lines: Record<string, [number, string, string]> = {
      name: [0, 'Employee name: ', FAKE.name],
      email: [1, 'Email: ', FAKE.email],
      pan: [2, 'PAN: ', FAKE.pan],
      aadhaar: [3, 'Aadhaar: ', AADHAAR],
      phone_in: [4, 'Mobile: ', FAKE.phoneIndia],
      credit_card: [5, 'Card on file: ', FAKE.creditCard],
      ssn_us: [6, 'US SSN: ', FAKE.ssnUs],
    };
    for (const c of candidates) {
      const [line, label, value] = lines[c.category];
      const x1 = 50 + font.widthOfTextAtSize(label, 12);
      const x2 = x1 + font.widthOfTextAtSize(value, 12);
      const baseline = 720 - line * 22;
      // Expected ink area: baseline-3 (descenders) to baseline+9 (cap height), in top-left fractions.
      const ink = { left: x1 / W, right: x2 / W, top: (H - (baseline + 9)) / H, bottom: (H - (baseline - 2.5)) / H };
      expect(c.rects).toHaveLength(1);
      const r = c.rects[0];
      expect(r.x, `${c.category} left edge`).toBeLessThanOrEqual(ink.left);
      expect(r.x + r.width, `${c.category} right edge`).toBeGreaterThanOrEqual(ink.right);
      expect(r.y, `${c.category} top edge`).toBeLessThanOrEqual(ink.top);
      expect(r.y + r.height, `${c.category} bottom edge`).toBeGreaterThanOrEqual(ink.bottom);
      // ...and doesn't swallow the label or the next line.
      expect(r.x).toBeGreaterThan((50 + font.widthOfTextAtSize(label, 12) * 0.6) / W);
      expect(r.height).toBeLessThan(22 / H);
    }
  });
});

describe('06-split-identifiers.pdf: identifiers split across pieces and lines', () => {
  it('finds the split PAN, split Aadhaar and wrapped email', async () => {
    const { candidates } = await scan('06-split-identifiers.pdf');
    const byCat = Object.fromEntries(candidates.map((c) => [c.category, c]));
    expect(byCat.pan?.matchedText).toBe(FAKE.pan);
    expect(byCat.aadhaar?.matchedText).toBe(AADHAAR);
    expect(byCat.email?.matchedText).toBe(FAKE.email);
    // The PAN is in 3 pieces on one line: merged into a single box.
    expect(byCat.pan.rects).toHaveLength(1);
    // The email wraps onto two lines: one box per line.
    expect(byCat.email.rects).toHaveLength(2);
  });
});

describe('scanned and other fixtures', () => {
  it('reports an image-only page as having no text', async () => {
    const { candidates, pageText } = await scan('07-scanned-image-only.pdf');
    expect(pageText).toEqual(['no-text']);
    expect(candidates).toEqual([]);
  });
  it('a document with no identifiers yields no candidates', async () => {
    const { candidates, pageText } = await scan('02-multi-page.pdf');
    expect(pageText.every((p) => p === 'has-text')).toBe(true);
    expect(candidates).toEqual([]);
  });
  it('finds text on rotated pages', async () => {
    const { pageText } = await scan('03-rotated-pages.pdf');
    expect(pageText).toEqual(['has-text', 'has-text', 'has-text', 'has-text']);
  });
  it('scans 100 pages in reasonable time', async () => {
    const t = performance.now();
    const { pageText } = await scan('12-large-100-pages.pdf');
    expect(pageText).toHaveLength(100);
    expect(performance.now() - t).toBeLessThan(15_000);
  });
});

describe('17-other-fonts.pdf: boxes still cover identifiers in Times, Courier and bold fonts', () => {
  it('every identifier is found and fully covered', async () => {
    const { OTHER_FONT_LINES } = await import('../../scripts/make-fixtures');
    const { candidates } = await scan('17-other-fonts.pdf');
    const doc = await PDFDocument.create();
    const fonts = [
      [await doc.embedFont(StandardFonts.TimesRoman), 11],
      [await doc.embedFont(StandardFonts.Courier), 10],
      [await doc.embedFont(StandardFonts.HelveticaBold), 14],
      [await doc.embedFont(StandardFonts.TimesRomanBold), 16],
    ] as const;
    const W = 595.28;
    const H = 841.89;
    const values = [FAKE.pan, AADHAAR, FAKE.email];
    let y = 760;
    let checked = 0;
    for (const [font, size] of fonts) {
      for (let i = 0; i < OTHER_FONT_LINES.length; i++) {
        const line = OTHER_FONT_LINES[i].replace('AADHAAR_PLACEHOLDER', AADHAAR);
        const value = values[i];
        const x1 = 60 + font.widthOfTextAtSize(line.slice(0, line.indexOf(value)), size);
        const x2 = x1 + font.widthOfTextAtSize(value, size);
        const c = candidates.find(
          (k) => k.matchedText === value && Math.abs(k.rects[0].y * H - (H - y - size * 0.4)) < size,
        );
        expect(c, `${value} in ${font.name} ${size}pt`).toBeDefined();
        const r = c!.rects[0];
        expect(r.x * W, `left edge, ${value}, ${font.name}`).toBeLessThanOrEqual(x1);
        expect((r.x + r.width) * W, `right edge, ${value}, ${font.name}`).toBeGreaterThanOrEqual(x2);
        checked++;
        y -= size * 1.8;
      }
    }
    expect(checked).toBe(12);
  });
});

describe('21-investment-statement.pdf: IDs on a statement like a CAS', () => {
  it('finds every account and ID number, and never a label', async () => {
    const { candidates } = await scan('21-investment-statement.pdf');
    const got = candidates.map((c) => [c.category, c.matchedText]);
    for (const expected of [
      ['masked_id', 'ABXXXXXX4Q'],
      ['demat', 'IN300000'],
      ['demat', '12345678'],
      ['demat', '12000000'],
      ['demat', '87654321'],
      ['account_id', '1234567/89'],
      ['account_id', '50100123456789'],
      ['gstin', '27ABCPT1234Q1Z9'],
      ['upi', 'asha.testuser@okexample'],
      ['address', '12, Example Road, Pune 411001'],
      ['long_number', '9876501234567'],
    ]) {
      expect(got).toContainEqual(expected);
    }
    for (const [, text] of got) expect(text).not.toMatch(/DP ID|Client ID|Folio|A\/c|GSTIN|Address/);
  });
});
