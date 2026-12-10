/**
 * Builds the "try a sample" files on the home page, in public/sample/:
 *   sample-payslip.pdf         an ordinary-looking payslip
 *   sample-bank-statement.pdf  an ordinary-looking bank statement
 * Both look real at first glance; the jokes are small and only show on a
 * second look. Every name and number is invented (fake IDs that only pass
 * format checks), so people can try the tool before trusting it with a real
 * document. No real people, brands, photos or artwork.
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
  text('Kettle Systems Pvt. Ltd.', L, 780, { size: 16, b: true });
  text('4th Floor, Tower B, Baner Road, Pune 411045', L, 762, { c: grey });
  text('Payslip for November 2026', L, 730, { size: 13, b: true });
  line(718);

  const details: [string, string, string, string][] = [
    ['Employee name', 'Rohan Mehta', 'Employee ID', 'KS-02041'],
    ['Date of birth', '14/08/1995', 'Designation', 'Senior Associate'],
    ['PAN', 'ABCPM1234Q', 'UAN', '100987654321'],
    ['Aadhaar', AADHAAR, 'Bank account no', '50100123456789'],
    ['Mobile', '+91 98765 43210', 'IFSC', 'BHRS0000412'],
    ['Email', 'rohan.mehta@example.com', 'Pay date', '30/11/2026'],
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
  text('Flat 402, Sunshine Heights, Kalyani Nagar, Pune 411006', L + 95, y);
  y -= 28;
  line(y + 12);

  text('Earnings', L, y - 6, { b: true });
  right('Amount (INR)', 290, y - 6, true);
  text('Deductions', 305, y - 6, { b: true });
  right('Amount (INR)', R, y - 6, true);
  y -= 26;
  const earn = [['Basic', '76,000'], ['House rent allowance', '30,400'], ['Work from home allowance (chai)', '1,200'], ['Special allowance', '46,400']];
  const ded = [['Provident fund', '9,120'], ['Professional tax', '200'], ['Income tax (TDS)', '14,850'], ['Group health insurance', '763']];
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
  right('24,933', R, y, true);
  y -= 30;
  text('Net pay: INR 1,29,067', L, y, { size: 12, b: true });
  y -= 34;
  text('Leave balance', L, y, { b: true });
  y -= 18;
  text('Earned leave', L, y, { c: grey });
  text('6', L + 95, y);
  text('Casual leave', 305, y, { c: grey });
  text('0.5 (used: Monday)', 305 + 95, y);
  y -= 34;
  text('This is a computer-generated payslip. No signature required.', L, y, { c: grey });

  text('Sample document. Every name and number on it is invented, for trying out Redacty.', L, 60, { size: 8, c: grey });
  await save(doc, 'sample-payslip.pdf');
}

// ── 2. Bank statement ───────────────────────────────────────────────────────
{
  const { doc, text, line, right } = await sheet('Sample bank statement (invented data)');
  text('Bharosa Co-operative Bank', L, 780, { size: 16, b: true });
  text('Koregaon Park Branch, Pune 411001', L, 762, { c: grey });
  text('Account statement: 1 January to 31 March 2026', L, 730, { size: 13, b: true });
  line(718);

  const details: [string, string, string, string][] = [
    ['Customer name', 'Neha Kulkarni', 'Customer ID', 'CUST-30411'],
    ['PAN', 'ABCPK6789L', 'Account no', '912010045678901'],
    ['Mobile', '+91 91234 56789', 'IFSC', 'BHRS0001995'],
    ['Email', 'neha.kulkarni@example.com', 'Account type', 'Savings'],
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
  text('House 7, Lane 5, Koregaon Park, Pune 411001', L + 90, y);
  y -= 30;
  line(y + 14);

  const cols = { date: L, desc: L + 62, debit: 410, credit: 470, bal: R };
  text('Date', cols.date, y, { b: true });
  text('Narration', cols.desc, y, { b: true });
  right('Debit', cols.debit, y, true);
  right('Credit', cols.credit, y, true);
  right('Balance', cols.bal, y, true);
  y -= 8;
  line(y);
  y -= 16;
  // The story is told only through ordinary-looking entries.
  // [date, narration, second line, debit, credit, balance]
  const rows: [string, string, string, string, string, string][] = [
    ['01/01', 'Opening balance', '', '', '', '64,250.00'],
    ['01/01', 'UPI/DR/600112/IRONWORKS GYM', 'ironworks.gym@okbharosa  GYM ANNUAL PLAN', '18,000.00', '', '46,250.00'],
    ['14/01', 'UPI/CR/601877/MUMMY', 'kulkarni.asha@okbharosa  for books', '', '2,000.00', '48,250.00'],
    ['14/01', 'UPI/DR/601902/MOVIE TICKETS', 'screen4.cinema@okbharosa', '1,040.00', '', '47,210.00'],
    ['31/01', 'NEFT/CR/BHIDE AND SONS/SALARY JAN 2026', '', '', '92,400.00', '1,39,610.00'],
    ['02/02', 'UPI/DR/603020/RENT FEB', 'landlord.joshi@okbharosa', '22,000.00', '', '1,17,610.00'],
    ['06/02', 'UPI/DR/603311/SHARMA TEA STALL', '', '20.00', '', '1,17,590.00'],
    ['06/02', 'UPI/DR/603318/SHARMA TEA STALL', '', '20.00', '', '1,17,570.00'],
    ['06/02', 'UPI/DR/603342/SHARMA TEA STALL', '', '20.00', '', '1,17,550.00'],
    ['06/02', 'UPI/DR/603367/SHARMA TEA STALL', '', '20.00', '', '1,17,530.00'],
    ['06/02', 'UPI/DR/603390/SHARMA TEA STALL', '', '20.00', '', '1,17,510.00'],
    ['06/02', 'UPI/DR/603402/SHARMA TEA STALL', '', '20.00', '', '1,17,490.00'],
    ['31/03', 'INTEREST CREDITED', '', '', '0.67', '1,17,490.67'],
  ];
  for (const [d, desc, note, dr, cr, bal] of rows) {
    text(d, cols.date, y);
    text(desc, cols.desc, y, { size: 9 });
    if (dr) right(dr, cols.debit, y);
    if (cr) right(cr, cols.credit, y);
    right(bal, cols.bal, y);
    if (note) {
      y -= 12;
      text(note, cols.desc, y, { size: 8.5, c: grey });
    }
    y -= 18;
  }
  line(y + 8);
  y -= 8;
  text('Closing balance', cols.desc, y, { b: true });
  right('1,17,490.67', cols.bal, y, true);

  text('Sample statement. Every name and number on it is invented, for trying out Redacty.', L, 60, { size: 8, c: grey });
  await save(doc, 'sample-bank-statement.pdf');
}
