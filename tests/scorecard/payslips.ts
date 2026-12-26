/**
 * Made-up payslips for Saved Layouts: three layouts, filled in for different
 * invented people. Names run from short to very long, addresses from two rows
 * to four (which pushes everything below them), and some fields are missing.
 * Every private value is recorded with where it was drawn, so a test can
 * check that a suggestion covers all of it. No real people or numbers.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from '@cantoo/pdf-lib';

export type PayslipLayout = 'columns' | 'table' | 'letter';

/** A private value as drawn: PDF points, origin bottom left. */
export interface Drawn {
  field: string;
  text: string;
  left: number;
  bottom: number;
  right: number;
  top: number;
}

export interface Payslip {
  name: string;
  layout: PayslipLayout;
  bytes: Uint8Array;
  width: number;
  height: number;
  secret: Drawn[];
  /** Ordinary text that a sure suggestion should leave alone. */
  open: Drawn[];
}

interface Person {
  name: string;
  id: string;
  pan: string;
  uan?: string;
  bank?: string;
  address: string[];
  role: string;
  net: string;
}

export const PEOPLE: Person[] = [
  { name: 'Meera Joshi', id: 'KS-1042', pan: 'ABCPJ1234Q', uan: '100200300401', bank: '30214455667', address: ['12 Lake Road', 'Pune 411001'], role: 'Analyst', net: '54,210.00' },
  { name: 'Venkata Satyanarayana Ramachandran Iyengar', id: 'KS-1077', pan: 'BCDPI2345R', uan: '100200300402', bank: '50100234567891', address: ['Flat 402, Sunrise Residency', 'Near Old Water Tank, Kothrud', 'Pune', 'Maharashtra 411038'], role: 'Senior Manager, Regional Operations', net: '1,54,210.00' },
  { name: 'Li Wu', id: 'KS-9', pan: 'CDEPW3456S', uan: '100200300403', bank: '1144', address: ['7 Mill Lane', 'Mumbai 400001'], role: 'Clerk', net: '9,120.00' },
  { name: 'Fatima Begum Shaikh', id: 'KS-2210', pan: 'DEFPS4567T', bank: '60214455667', address: ['House 18, Block C', 'Green Park Extension', 'New Delhi 110016'], role: 'Designer', net: '71,005.50' },
  { name: 'Christopher Alexander Fernandes', id: 'KS-3301', pan: 'EFGPF5678U', uan: '100200300405', address: ['9 Church Street', 'Margao, Goa 403601'], role: 'Team Lead', net: '88,400.00' },
  { name: 'Asha K', id: 'KS-4', pan: 'FGHPK6789V', uan: '100200300406', bank: '70214455668', address: ['Plot 5, Sector 21', 'Opposite City Mall', 'Gurugram 122016'], role: 'HR Executive', net: '45,000.00' },
  { name: 'Thirunavukkarasu Muthukumaraswamy', id: 'KS-5120', pan: 'GHIPM7890W', uan: '100200300407', bank: '80214455669', address: ['221 Temple Street', 'Second Floor, Rear Wing', 'Mylapore', 'Chennai 600004'], role: 'Engineer', net: '96,750.25' },
];

const A4: [number, number] = [595.28, 841.89];
const DAYS = ['30', '31', '29', '30', '28', '31', '30'];

export async function makePayslip(layout: PayslipLayout, n: number): Promise<Payslip> {
  const p = PEOPLE[n % PEOPLE.length];
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage(A4);
  const secret: Drawn[] = [];
  const open: Drawn[] = [];

  const put = (s: string, x: number, y: number, size = 10, f: PDFFont = font): Drawn => {
    page.drawText(s, { x, y, size, font: f, color: rgb(0.1, 0.1, 0.1) });
    return { field: '', text: s, left: x, right: x + f.widthOfTextAtSize(s, size), bottom: y, top: y + size * 0.72 };
  };
  const hide = (field: string, s: string, x: number, y: number, size = 10, f = font) => secret.push({ ...put(s, x, y, size, f), field });
  const show = (s: string, x: number, y: number, size = 10, f = font) => open.push({ ...put(s, x, y, size, f), field: 'open' });
  const edge = (s: string, x: number) => x - font.widthOfTextAtSize(s, 10);

  if (layout === 'columns') {
    show('Kettle Systems Pvt. Ltd.', 50, 780, 16, bold);
    show('Payslip for the month', 50, 752, 12, bold);
    let y = 715;
    const row = (label: string, field: string, value: string | undefined, secretValue = true) => {
      if (value === undefined) return;
      show(label, 50, y);
      if (secretValue) hide(field, value, 170, y);
      else show(value, 170, y);
      y -= 20;
    };
    row('Employee Name', 'name', p.name);
    row('Employee ID', 'id', p.id);
    row('Designation', 'role', p.role, false);
    show('Address', 50, y);
    for (const line of p.address) {
      hide('address', line, 170, y);
      y -= 13;
    }
    y -= 7;
    row('PAN', 'pan', p.pan);
    row('UAN', 'uan', p.uan);
    row('Bank Account No', 'bank', p.bank);
    row('Days Paid', 'days', DAYS[n % 7], false);
    y -= 16;
    show('Earnings', 50, y, 10, bold);
    show('Amount', 250, y, 10, bold);
    y -= 18;
    for (const [k, v] of [['Basic', '40,000.00'], ['House Rent Allowance', '12,000.00'], ['Special Allowance', '8,500.00']]) {
      show(k, 50, y);
      show(v, edge(v, 300), y);
      y -= 16;
    }
    show('Net Pay', 50, y - 8, 11, bold);
    hide('net', p.net, edge(p.net, 300), y - 8);
    show('This is a computer generated payslip and needs no signature.', 50, 60, 8);
  } else if (layout === 'table') {
    show('BRIGHTWATER FOODS', 220, 790, 15, bold);
    show('SALARY SLIP', 262, 770, 11, bold);
    // Labels sit above their values, in a grid.
    const cell = (label: string, field: string, value: string | undefined, x: number, y: number) => {
      show(label, x, y, 8);
      if (value !== undefined) hide(field, value, x, y - 14, 10);
    };
    cell('Name of Employee', 'name', p.name, 45, 735);
    cell('Emp Code', 'id', p.id, 320, 735);
    show('Location', 460, 735, 8);
    show('Head Office', 460, 721);
    cell('Income Tax PAN', 'pan', p.pan, 45, 695);
    cell('Provident Fund UAN', 'uan', p.uan, 190, 695);
    cell('Salary Account', 'bank', p.bank, 320, 695);
    show('Pay Days', 460, 695, 8);
    show(DAYS[n % 7], 460, 681);
    show('Gross Salary', 45, 640);
    show('60,500.00', edge('60,500.00', 540), 640);
    show('Total Deductions', 45, 622);
    show('6,290.00', edge('6,290.00', 540), 622);
    show('Take Home Salary', 45, 604);
    hide('net', p.net, edge(p.net, 540), 604);
    show('Queries about this slip go to the payroll desk within seven days.', 45, 560, 8);
  } else {
    // A letter: the name and address have no label at all.
    show('Northwind Textiles Limited', 60, 785, 14, bold);
    show('Registered Office, Industrial Estate, Phase Two', 60, 768, 9);
    let y = 720;
    show('To', 60, y);
    y -= 16;
    hide('name', p.name, 60, y);
    y -= 14;
    for (const line of p.address) {
      hide('address', line, 60, y);
      y -= 14;
    }
    y -= 18;
    show('Subject: Your salary for this month', 60, y, 10, bold);
    y -= 26;
    show('We have credited your salary as shown below.', 60, y);
    y -= 26;
    const line = (label: string, field: string, value: string | undefined) => {
      if (value === undefined) return;
      show(label, 60, y);
      hide(field, value, 60 + font.widthOfTextAtSize(`${label} `, 10), y);
      y -= 18;
    };
    line('Staff Number:', 'id', p.id);
    line('PAN:', 'pan', p.pan);
    line('Credited to account:', 'bank', p.bank);
    line('Amount credited (INR):', 'net', p.net);
    y -= 20;
    show('Please keep this letter for your records.', 60, y);
    show('For Northwind Textiles Limited', 60, y - 40);
    show('Authorised Signatory', 60, y - 80);
  }
  return { name: `${layout}-${n + 1}.pdf`, layout, bytes: await doc.save({ useObjectStreams: false }), width: A4[0], height: A4[1], secret, open };
}

/** Twenty files, three layouts. */
export async function makePayslips(): Promise<Payslip[]> {
  const out: Payslip[] = [];
  for (const [layout, count] of [['columns', 7], ['table', 7], ['letter', 6]] as const) {
    for (let n = 0; n < count; n++) out.push(await makePayslip(layout, n));
  }
  return out;
}
