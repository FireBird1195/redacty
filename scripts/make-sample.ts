/**
 * Builds public/sample/sample-payslip.pdf: the "try a sample" file on the home
 * page. Every detail in it is invented (see fixture-values.ts), so people can
 * try the tool before trusting it with a real document.
 * Run with:  node scripts/make-sample.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { FAKE } from './fixture-values.ts';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sample');
mkdirSync(OUT, { recursive: true });

// Same Verhoeff-valid fake Aadhaar as the test fixtures.
const AADHAAR = '2345 6789 0124';

const doc = await PDFDocument.create({ updateMetadata: false });
doc.setTitle('Sample payslip (invented data)');
const font = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const page = doc.addPage([595.28, 841.89]);
const ink = rgb(0.1, 0.1, 0.1);
const grey = rgb(0.4, 0.4, 0.4);
const rule = rgb(0.8, 0.8, 0.8);
const L = 50;
const R = 545;

const text = (s: string, x: number, y: number, o: { size?: number; b?: boolean; c?: typeof ink } = {}) =>
  page.drawText(s, { x, y, size: o.size ?? 10, font: o.b ? bold : font, color: o.c ?? ink });
const line = (y: number) => page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.6, color: rule });
const right = (s: string, xr: number, y: number, b = false) =>
  text(s, xr - (b ? bold : font).widthOfTextAtSize(s, 10), y, { b });

text('Example Engineering Pvt. Ltd.', L, 780, { size: 16, b: true });
text('Plot 12, Sample Industrial Area, Pune 411001', L, 762, { c: grey });
text('Payslip for November 2026', L, 730, { size: 13, b: true });
line(718);

const details: [string, string, string, string][] = [
  ['Employee name', FAKE.name, 'Employee ID', 'EMP-00417'],
  ['Date of birth', '14/08/1995', 'Department', 'Quality'],
  ['PAN', FAKE.pan, 'UAN', '100987654321'],
  ['Aadhaar', AADHAAR, 'Bank account no', '50100123456789'],
  ['Mobile', FAKE.phoneIndia, 'IFSC', 'EXMP0001234'],
  ['Email', FAKE.email, 'Pay date', '30/11/2026'],
];
let y = 698;
for (const [k1, v1, k2, v2] of details) {
  text(k1, L, y, { c: grey });
  text(v1, L + 95, y);
  text(k2, 305, y, { c: grey });
  text(v2, 305 + 95, y);
  y -= 20;
}
text('Address', L, y, { c: grey });
text('Flat 4B, Example Residency, MG Road, Pune 411001', L + 95, y);
y -= 28;
line(y + 12);

text('Earnings', L, y - 6, { b: true });
right('Amount (INR)', 290, y - 6, true);
text('Deductions', 305, y - 6, { b: true });
right('Amount (INR)', R, y - 6, true);
y -= 26;
const earn = [['Basic', '76,000'], ['House rent allowance', '30,400'], ['Special allowance', '47,600']];
const ded = [['Provident fund', '9,120'], ['Professional tax', '200'], ['Income tax (TDS)', '14,850']];
for (let i = 0; i < 3; i++) {
  text(earn[i][0], L, y);
  right(earn[i][1], 290, y);
  text(ded[i][0], 305, y);
  right(ded[i][1], R, y);
  y -= 18;
}
line(y + 6);
y -= 10;
text('Gross earnings', L, y, { b: true });
right('1,54,000', 290, y, true);
text('Total deductions', 305, y, { b: true });
right('24,170', R, y, true);
y -= 30;
text('Net pay: INR 1,29,830', L, y, { size: 12, b: true });

text('Sample document. Every name and number on it is invented, for trying out Redacty.', L, 60, { size: 8, c: grey });

const bytes = await doc.save({ useObjectStreams: false });
writeFileSync(join(OUT, 'sample-payslip.pdf'), bytes);
console.log(`sample-payslip.pdf ${(bytes.length / 1024).toFixed(1)} KB`);
