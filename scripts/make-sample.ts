/**
 * Builds the "try a sample" files on the home page, in public/sample/:
 *   sample-payslip.pdf         a payslip from a certain metal-masked villain
 *   sample-bank-statement.pdf  a bank statement with a lot of 3 AM biryani
 * Every name and number is invented (parody names, fake IDs that only pass
 * format checks), so people can try the tool before trusting it with a real
 * document. No real people, photos or artwork.
 * Run with:  node scripts/make-sample.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from '@cantoo/pdf-lib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sample');
mkdirSync(OUT, { recursive: true });

// Same Verhoeff-valid fake Aadhaar as the test fixtures.
const AADHAAR = '2345 6789 0124';

const ink = rgb(0.1, 0.1, 0.1);
const grey = rgb(0.4, 0.4, 0.4);
const rule = rgb(0.8, 0.8, 0.8);
const accent = rgb(0.7, 0.15, 0.12);
const L = 50;
const R = 545;

async function sheet(title: string) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);
  const page = doc.addPage([595.28, 841.89]);
  return { doc, page, ...pen(page, font, bold, italic) };
}

function pen(page: PDFPage, font: PDFFont, bold: PDFFont, italic: PDFFont) {
  const text = (s: string, x: number, y: number, o: { size?: number; b?: boolean; i?: boolean; c?: typeof ink } = {}) =>
    page.drawText(s, { x, y, size: o.size ?? 10, font: o.b ? bold : o.i ? italic : font, color: o.c ?? ink });
  const line = (y: number, x1 = L, x2 = R) => page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.6, color: rule });
  const right = (s: string, xr: number, y: number, b = false, size = 10) =>
    text(s, xr - (b ? bold : font).widthOfTextAtSize(s, size), y, { b, size });
  return { text, line, right };
}

async function save(doc: PDFDocument, name: string) {
  const bytes = await doc.save({ useObjectStreams: false });
  writeFileSync(join(OUT, name), bytes);
  console.log(`${name} ${(bytes.length / 1024).toFixed(1)} KB`);
}

// ── 1. Payslip ──────────────────────────────────────────────────────────────
{
  const { doc, text, line, right } = await sheet('Sample payslip (invented data)');
  text('Stork Industries Pvt. Ltd.', L, 780, { size: 16, b: true });
  text('Plot 3000, Love You Lane, Bandra Kurla Complex, Mumbai 400051', L, 762, { c: grey });
  text('Payslip for November 2026', L, 730, { size: 13, b: true });
  line(718);

  const details: [string, string, string, string][] = [
    ['Employee name', 'Victor Von Dhoom', 'Employee ID', 'EMP-03000'],
    ['Date of birth', '14/08/1995', 'Designation', 'Chief Villain Officer'],
    ['PAN', 'ABCPD1234Q', 'UAN', '100987654321'],
    ['Aadhaar', AADHAAR, 'Bank account no', '50100123456789'],
    ['Mobile', '+91 98765 43210', 'IFSC', 'STRK0003000'],
    ['Email', 'victor.dhoom@example.com', 'Pay date', '30/11/2026'],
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
  text('Flat 13, Villain Vista, Juhu Tara Road, Mumbai 400049', L + 95, y);
  y -= 28;
  line(y + 12);

  text('Earnings', L, y - 6, { b: true });
  right('Amount (INR)', 290, y - 6, true);
  text('Deductions', 305, y - 6, { b: true });
  right('Amount (INR)', R, y - 6, true);
  y -= 26;
  const earn = [['Basic', '76,000'], ['Hideout rent allowance', '30,400'], ['Cape dry-cleaning allowance', '12,000'], ['Special allowance', '35,600']];
  const ded = [['Provident fund', '9,120'], ['Professional tax', '200'], ['Income tax (TDS)', '14,850'], ['Mask polish (company store)', '1,000']];
  for (let i = 0; i < earn.length; i++) {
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
  right('25,170', R, y, true);
  y -= 30;
  text('Net pay: INR 1,28,830', L, y, { size: 12, b: true });
  y -= 34;
  text('Note from HR: please stop calling the interns "minions". It is not in the handbook.', L, y, { i: true, c: accent });

  text('Sample document. Every name and number is invented. Any resemblance to a metal-masked monarch is purely coincidental.', L, 60, { size: 8, c: grey });
  await save(doc, 'sample-payslip.pdf');
}

// ── 2. Bank statement ───────────────────────────────────────────────────────
{
  const { doc, text, line, right } = await sheet('Sample bank statement (invented data)');
  text('Bank of Bharosa', L, 780, { size: 16, b: true });
  text('Sharmaji Nagar Branch, Pune 411001  ·  "We trust you. Mostly."', L, 762, { c: grey });
  text('Account statement: 1 to 30 November 2026', L, 730, { size: 13, b: true });
  line(718);

  const details: [string, string, string, string][] = [
    ['Customer name', 'Binod Kumar', 'Customer ID', 'CUST-77777'],
    ['PAN', 'ABCPK6789L', 'Account no', '912010045678901'],
    ['Mobile', '+91 91234 56789', 'IFSC', 'BHRS0001995'],
    ['Email', 'binod.kumar@example.com', 'Account type', 'Savings (mostly spending)'],
  ];
  let y = 698;
  for (const [k1, v1, k2, v2] of details) {
    text(k1, L, y, { c: grey });
    text(v1, L + 90, y);
    text(k2, 305, y, { c: grey });
    text(v2, 305 + 80, y);
    y -= 20;
  }
  text('Address', L, y, { c: grey });
  text('House 7, Moye Moye Road, Koregaon Park, Pune 411001', L + 90, y);
  y -= 30;
  line(y + 14);

  const cols = { date: L, desc: L + 62, debit: 410, credit: 470, bal: R };
  text('Date', cols.date, y, { b: true });
  text('Description', cols.desc, y, { b: true });
  right('Debit', cols.debit, y, true);
  right('Credit', cols.credit, y, true);
  right('Balance', cols.bal, y, true);
  y -= 8;
  line(y);
  y -= 16;
  const rows: [string, string, string, string, string][] = [
    ['01/11', 'Opening balance', '', '', '42,000.00'],
    ['01/11', 'NEFT salary from Stork Industries', '', '1,28,830.00', '1,70,830.00'],
    ['03/11', 'UPI biryani.at.3am@okbharosa  Biryani (again)', '649.00', '', '1,70,181.00'],
    ['07/11', 'UPI sharmajikabeta@upi  Returned his cricket bat', '1,200.00', '', '1,68,981.00'],
    ['12/11', 'UPI rasode@okbharosa  Rasode mein kaun tha? Catering', '3,400.00', '', '1,65,581.00'],
    ['15/11', 'POS Chai Tapri  Cutting chai x 27', '540.00', '', '1,65,041.00'],
    ['21/11', 'UPI fitclub@upi  Gym membership (visited once)', '2,999.00', '', '1,62,042.00'],
    ['28/11', 'UPI mummy@okbharosa  Ghar ka kharcha', '15,000.00', '', '1,47,042.00'],
  ];
  for (const [d, desc, dr, cr, bal] of rows) {
    text(d, cols.date, y);
    text(desc, cols.desc, y, { size: 9.5 });
    if (dr) right(dr, cols.debit, y);
    if (cr) right(cr, cols.credit, y);
    right(bal, cols.bal, y);
    y -= 19;
  }
  line(y + 8);
  y -= 8;
  text('Closing balance', cols.desc, y, { b: true });
  right('1,47,042.00', cols.bal, y, true);
  y -= 34;
  text('Spending insight: you ordered biryani after midnight 11 times this month. We are not judging.', L, y, { i: true, c: accent });

  text('Sample statement. Every name, number and biryani on it is invented, for trying out Redacty.', L, 60, { size: 8, c: grey });
  await save(doc, 'sample-bank-statement.pdf');
}
