/**
 * A made-up set of documents for the eight kinds of detail that iLovePDF's
 * "Smart redact" lists: person names, company names, SSNs and ID numbers,
 * dates of birth, addresses, phones and emails, account and policy numbers,
 * and medical record numbers.
 *
 * Unlike corpus.ts (Indian documents only), these are a mix of what people
 * actually redact: US hospital and insurance papers, UK letters, Indian
 * hospital bills and policies, emails, contracts and signature blocks. Every
 * one also carries decoys that must NOT be suggested: amounts, invoice and
 * order numbers, visit dates, diagnosis and procedure codes, headings, and
 * generic department names.
 *
 * Two sets:
 *  - "dev": the documents the detector was tuned on.
 *  - "heldout": written at the same time, with different layouts and
 *    wording. Its misses were looked at once, to find bugs.
 *  - "blind": written after all the tuning was done and scored once, with
 *    nothing changed afterwards. Its score is the honest one.
 *
 * Every person, company, number and address is invented by a seeded random
 * generator. Numbers pass the format and checksum rules real ones do
 * (SSN ranges, NHS mod 11, ABA routing, Luhn, Verhoeff), because that is
 * what a detector checks; they are not anyone's.
 */
import { luhnValid, verhoeffValid } from '../../src/detect/validators';

export type SmartKind = 'person' | 'company' | 'id' | 'dob' | 'address' | 'contact' | 'account' | 'medical';

export const SMART_KIND_LABELS: Record<SmartKind, string> = {
  person: 'Person names',
  company: 'Company names',
  id: 'SSNs & ID numbers',
  dob: 'Dates of birth',
  address: 'Addresses',
  contact: 'Phones & emails',
  account: 'Account & policy numbers',
  medical: 'Medical record numbers',
};

export interface Planted {
  kind: SmartKind;
  start: number;
  end: number;
}

export interface SmartDoc {
  id: string;
  set: 'dev' | 'heldout' | 'blind';
  text: string;
  planted: Planted[];
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// People from many places: US/UK, Hispanic, Indian, East Asian, African, Middle Eastern.
const US_FIRST = ['James', 'Emily', 'Michael', 'Sarah', 'Robert', 'Jennifer', 'David', 'Jessica', 'William', 'Ashley', 'Thomas', 'Laura', 'Daniel', 'Megan', 'Brian', 'Rachel', 'Kevin', 'Heather', 'Steven', 'Amanda'];
const US_LAST = ['Smith', 'Johnson', 'Carter', 'Thompson', 'Anderson', 'Mitchell', 'Robinson', 'Walker', 'Harrison', 'Sullivan', 'Fitzgerald', 'Henderson', 'Patterson', 'Morrison', 'Caldwell', 'Gallagher', 'Whitaker', 'Donovan', 'Holloway', 'Pruitt'];
const HISP_FIRST = ['Carlos', 'Maria', 'Alejandro', 'Lucia', 'Javier', 'Sofia'];
const HISP_LAST = ['Gonzalez', 'Ramirez', 'Lopez-Garcia', 'Hernandez', 'Castillo', 'Delgado'];
const IN_FIRST = ['Rohan', 'Priya', 'Arjun', 'Ananya', 'Imran', 'Lakshmi', 'Gurpreet', 'Kavya'];
const IN_LAST = ['Mehta', 'Nair', 'Reddy', 'Kulkarni', 'Shaikh', 'Banerjee', 'Iyer', 'Deshpande'];
const OTHER_FULL = ['Wei Zhang', 'Hiroshi Tanaka', 'Min-jun Park', 'Chinedu Okafor', 'Amara Nwosu', 'Omar Haddad', 'Leila Farahani', 'Siobhan O\'Connell', 'Lars Johansson', 'Katarzyna Nowak'];

// Fictional companies, shaped like real ones.
const COMPANIES = [
  'Northwind Traders Inc.',
  'Globex Corporation',
  'Initech LLC',
  'Vandelay Industries',
  'Brightline Mutual Insurance Company',
  'Pinecrest Capital Partners LLP',
  'Halvorsen Logistics GmbH',
  'Bluefield Analytics Ltd',
  'Kestrel Pharmaceuticals plc',
  'Juniper Ridge Health Partners',
  'Sahyadri Care Hospitals Pvt. Ltd.',
  'Bharosa Finance Private Limited',
  'Aranya Agro Industries Ltd.',
  'Meridian Software Solutions Pvt Ltd',
  'Tidewater Federal Credit Union',
  'Oakhurst Medical Group',
];
const INSURERS = ['Brightline Mutual Insurance Company', 'Evergreen Life Assurance Co.', 'Suraksha General Insurance Co. Ltd.', 'Harborview Health Plan, Inc.', 'Nirbhay Health Insurance Company Limited'];
const HOSPITALS = ['St. Brigid Regional Medical Center', 'Mercy Valley Hospital', 'Sahyadri Care Hospitals Pvt. Ltd.', 'Lakeshore Children\'s Hospital', 'Kaveri Multispeciality Hospital'];

const US_PLACES: [string, string, string][] = [
  ['Springfield', 'IL', '627'],
  ['Austin', 'TX', '787'],
  ['Columbus', 'OH', '432'],
  ['Portland', 'OR', '972'],
  ['Raleigh', 'NC', '276'],
  ['Madison', 'WI', '537'],
  ['Tampa', 'FL', '336'],
  ['Denver', 'CO', '802'],
];
const US_STREETS = ['Elm Street', 'Maple Avenue', 'Oak Ridge Road', 'Willow Lane', 'Sunset Boulevard', 'Cedar Court', 'Lakeview Drive', 'Pine Hollow Way', 'N. Main St.', 'W 42nd St'];
const UK_PLACES: [string, string][] = [
  ['London', 'NW1 6XE'],
  ['Manchester', 'M1 4BT'],
  ['Leeds', 'LS2 9JT'],
  ['Bristol', 'BS1 5TR'],
  ['Edinburgh', 'EH1 1YZ'],
];
const UK_STREETS = ['Baker Street', 'Station Road', 'Victoria Avenue', 'Church Lane', 'Kingsway'];
const IN_PLACES: [string, string, string][] = [
  ['Kothrud', 'Pune', '411038'],
  ['Koramangala', 'Bengaluru', '560034'],
  ['Anna Nagar', 'Chennai', '600040'],
  ['Banjara Hills', 'Hyderabad', '500034'],
  ['Salt Lake', 'Kolkata', '700091'],
];

class Builder {
  text = '';
  planted: Planted[] = [];
  add(s: string) {
    this.text += s;
    return this;
  }
  plant(kind: SmartKind, value: string) {
    this.planted.push({ kind, start: this.text.length, end: this.text.length + value.length });
    this.text += value;
    return this;
  }
}

export type Gen = ReturnType<typeof makeGen>;

function makeGen(seed: number) {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const digits = (n: number) => Array.from({ length: n }, () => int(0, 9)).join('');
  const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + int(0, 25))).join('');
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');

  const person = () => {
    const x = r();
    if (x < 0.45) return `${pick(US_FIRST)} ${pick(US_LAST)}`;
    if (x < 0.6) return `${pick(US_FIRST)} ${letters(1)}. ${pick(US_LAST)}`;
    if (x < 0.72) return `${pick(HISP_FIRST)} ${pick(HISP_LAST)}`;
    if (x < 0.88) return `${pick(IN_FIRST)} ${pick(IN_LAST)}`;
    return pick(OTHER_FULL);
  };
  const westerner = () => `${pick(US_FIRST)} ${pick(US_LAST)}`;

  const ssn = (style = int(0, 2)) => {
    let area = int(1, 899);
    if (area === 666) area = 667;
    const a = pad(area, 3);
    const g = pad(int(1, 99));
    const s = pad(int(1, 9999), 4);
    return style === 0 ? `${a}-${g}-${s}` : style === 1 ? `${a} ${g} ${s}` : `${a}${g}${s}`;
  };
  const itin = () => `9${digits(2)}-${pick(['70', '78', '83', '88', '91', '94'])}-${digits(4)}`;
  const ein = () => `${pick(['12', '27', '36', '45', '52', '81', '94'])}-${digits(7)}`;
  const ukNi = () => `${pick(['AB', 'CE', 'JG', 'PR', 'TW', 'NH'])} ${digits(2)} ${digits(2)} ${digits(2)} ${pick(['A', 'B', 'C', 'D'])}`;
  const nhs = () => {
    for (;;) {
      const d = digits(9);
      const sum = [...d].reduce((s, c, i) => s + Number(c) * (10 - i), 0);
      const check = 11 - (sum % 11);
      if (check === 10) continue;
      const full = d + (check === 11 ? 0 : check);
      return `${full.slice(0, 3)} ${full.slice(3, 6)} ${full.slice(6)}`;
    }
  };
  const sin = () => {
    for (;;) {
      const d = `${int(1, 7)}${digits(8)}`;
      let s = 0;
      for (let i = 0; i < 9; i++) {
        let n = Number(d[i]);
        if (i % 2 === 1) {
          n *= 2;
          if (n > 9) n -= 9;
        }
        s += n;
      }
      if (s % 10 === 0) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
    }
  };
  const aba = () => {
    for (;;) {
      const d = `0${int(1, 9)}${digits(6)}`;
      for (let c = 0; c < 10; c++) {
        const f = d + c;
        const w = [3, 7, 1, 3, 7, 1, 3, 7, 1];
        if ([...f].reduce((s, x, i) => s + Number(x) * w[i], 0) % 10 === 0) return f;
      }
    }
  };
  const aadhaar = () => {
    for (;;) {
      const body = `${int(2, 9)}${digits(10)}`;
      for (let d = 0; d < 10; d++) {
        const full = body + d;
        if (verhoeffValid(full)) return `${full.slice(0, 4)} ${full.slice(4, 8)} ${full.slice(8)}`;
      }
    }
  };
  const card = () => {
    const body = `5${int(1, 5)}${digits(13)}`;
    for (let d = 0; d < 10; d++) if (luhnValid(body + d)) return (body + d).replace(/(\d{4})(?=\d)/g, '$1 ');
    return '';
  };
  const pan = () => `${letters(3)}P${letters(1)}${digits(4)}${letters(1)}`;
  const mbi = () => {
    const A = 'ACDEFGHJKMNPQRTUVWXY';
    const AN = A + '0123456789';
    const a = () => pick([...A]);
    const an = () => pick([...AN]);
    return `${int(1, 9)}${a()}${an()}${int(0, 9)}-${a()}${an()}${int(0, 9)}-${a()}${a()}${int(0, 9)}${int(0, 9)}`;
  };

  const usPhone = () => {
    const area = `${int(2, 9)}${int(0, 8)}${int(0, 9)}`;
    const ex = `${int(2, 9)}${digits(2)}`;
    const line = digits(4);
    return pick([`(${area}) ${ex}-${line}`, `${area}-${ex}-${line}`, `${area}.${ex}.${line}`, `+1 ${area} ${ex} ${line}`, `+1 (${area}) ${ex}-${line}`, `1-${area}-${ex}-${line}`]);
  };
  const ukPhone = () => pick([`+44 20 ${int(3, 8)}${digits(3)} ${digits(4)}`, `07${int(4, 9)}${digits(2)} ${digits(6)}`, `020 ${int(3, 8)}${digits(3)} ${digits(4)}`, `+44 7${int(4, 9)}${digits(2)} ${digits(6)}`]);
  const inMobile = () => {
    const d = `${int(6, 9)}${digits(9)}`;
    return pick([d, `+91 ${d.slice(0, 5)} ${d.slice(5)}`, `+91-${d}`, `${d.slice(0, 5)} ${d.slice(5)}`]);
  };
  const inLandline = () => pick([`020-${int(2, 7)}${digits(7)}`, `(022) ${int(2, 6)}${digits(3)} ${digits(4)}`, `080 ${int(2, 6)}${digits(3)} ${digits(4)}`, `+91 40 ${int(2, 6)}${digits(3)} ${digits(4)}`]);
  const email = (n: string) => {
    const [f, ...rest] = n.toLowerCase().replace(/[^a-z ]/g, '').split(' ');
    const l = rest[rest.length - 1] ?? 'x';
    return pick([`${f}.${l}@example.com`, `${f[0]}${l}${digits(2)}@mail.example.org`, `${f}_${l}@example.co.uk`, `${l}.${f}@example.in`]);
  };

  const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dob = () => {
    const y = int(1940, 2008);
    const m = int(1, 12);
    const d = int(1, 28);
    const ord = d === 1 || d === 21 ? 'st' : d === 2 || d === 22 ? 'nd' : d === 3 || d === 23 ? 'rd' : 'th';
    return pick([
      `${pad(m)}/${pad(d)}/${y}`,
      `${pad(d)}/${pad(m)}/${y}`,
      `${pad(d)}-${month[m - 1].slice(0, 3)}-${y}`,
      `${month[m - 1]} ${d}, ${y}`,
      `${month[m - 1]} ${d}${ord}, ${y}`,
      `${y}-${pad(m)}-${pad(d)}`,
      `${pad(d)}.${pad(m)}.${y}`,
      `${d} ${month[m - 1]} ${y}`,
      `${d}${ord} ${month[m - 1]} ${y}`,
    ]);
  };
  // A date that is NOT a birth date: visit, admission, statement.
  const otherDate = () => `${pad(int(1, 12))}/${pad(int(1, 28))}/2026`;

  const usAddress = (multiLine = r() < 0.5) => {
    const [city, st, zip3] = pick(US_PLACES);
    const unit = r() < 0.5 ? `, ${pick(['Apt', 'Apt.', 'Suite', 'Unit', '#'])} ${int(1, 40)}${pick(['', 'B', 'C'])}`.replace('# ', '#') : '';
    const zip = `${zip3}${digits(2)}${r() < 0.3 ? `-${digits(4)}` : ''}`;
    const street = `${int(12, 9800)} ${pick(US_STREETS)}${unit}`;
    return multiLine ? `${street}\n${city}, ${st} ${zip}` : `${street}, ${city}, ${st} ${zip}`;
  };
  const poBox = () => {
    const [city, st, zip3] = pick(US_PLACES);
    return `P.O. Box ${int(100, 9999)}, ${city}, ${st} ${zip3}${digits(2)}`;
  };
  const ukAddress = () => {
    const [city, pc] = pick(UK_PLACES);
    return `${pick(['', `Flat ${int(1, 12)}, `])}${int(1, 220)} ${pick(UK_STREETS)}, ${city} ${pc}`;
  };
  const inAddress = () => {
    const [loc, city, pin] = pick(IN_PLACES);
    return `${pick(['Flat', 'B-', 'House No.'])} ${int(1, 400)}, ${pick(['Shanti Kunj', 'Sai Residency', 'Lake View Apartments'])}, ${loc}, ${city} ${pin}`.replace('B- ', 'B-');
  };

  return { r, int, pick, digits, letters, person, westerner, ssn, itin, ein, ukNi, nhs, sin, aba, aadhaar, card, pan, mbi, usPhone, ukPhone, inMobile, inLandline, email, dob, otherDate, usAddress, poBox, ukAddress, inAddress };
}

// ---------------------------------------------------------------- dev set

/** US hospital discharge summary. */
function usDischarge(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const doc = g.westerner();
  const b = new Builder()
    .plant('company', g.pick(HOSPITALS.slice(0, 2)))
    .add('\nDISCHARGE SUMMARY\n\nPatient Name: ')
    .plant('person', p)
    .add('\tMRN: ')
    .plant('medical', g.digits(8))
    .add('\nDOB: ')
    .plant('dob', g.dob())
    .add('\tSex: F\tAge: 47\nSSN: ')
    .plant('id', g.ssn(0))
    .add('\nAddress: ')
    .plant('address', g.usAddress(false))
    .add('\nPhone: ')
    .plant('contact', g.usPhone())
    .add('\nAdmission date: ')
    .add(g.otherDate())
    .add('\tDischarge date: ')
    .add(g.otherDate())
    .add('\nAttending physician: Dr. ')
    .plant('person', doc)
    .add('\nInsurance: ')
    .plant('company', g.pick(INSURERS))
    .add('\nMember ID: ')
    .plant('account', `${g.letters(3)}${g.digits(9)}`)
    .add('\tGroup No: ')
    .plant('account', g.digits(7))
    .add(`\n\nDiagnosis: Type 2 diabetes mellitus (E11.9), essential hypertension (I10).\nProcedure: CPT 99223. Hemoglobin A1c 7.8%, BMI 31.2.\nFollow up with Endocrinology in 2 weeks. Total charges $14,820.50. Page 1 of 3\n`);
  return { id: `us-discharge-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

/** US insurance claim letter with a signature block. */
function usClaimLetter(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const adjuster = g.westerner();
  const insurer = g.pick(INSURERS);
  const b = new Builder()
    .plant('company', insurer)
    .add('\nClaims Department\n')
    .add(`${g.otherDate()}\n\n`)
    .plant('person', p)
    .add('\n')
    .plant('address', g.usAddress(true))
    .add('\n\nRe: Claim Number: ')
    .plant('account', `CLM-2026-${g.digits(7)}`)
    .add('\nPolicy Number: ')
    .plant('account', `HO-${g.digits(4)}-${g.digits(4)}`)
    .add('\n\nDear ')
    .plant('person', p.split(' ')[0])
    .add(',\nWe received your claim for water damage on ')
    .add(g.otherDate())
    .add('. Your deductible is $1,000 and the approved amount is $6,240.00. Payment will be sent to your account at ')
    .plant('company', 'Tidewater Federal Credit Union')
    .add(' (routing number ')
    .plant('account', g.aba())
    .add(', account ending 4821).\nIf you have questions, contact our Customer Service team.\n\nSincerely,\n\n')
    .plant('person', adjuster)
    .add('\nSenior Claims Adjuster\n')
    .plant('contact', g.usPhone())
    .add(' | ')
    .plant('contact', g.email(adjuster))
    .add('\n');
  return { id: `us-claim-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

/** US W-9 / onboarding form for a contractor. */
function usOnboarding(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const co = g.pick(COMPANIES.slice(0, 10));
  const b = new Builder()
    .add('NEW VENDOR SETUP FORM\nPlease print clearly.\n\n')
    .add('Legal name: ')
    .plant('person', p)
    .add('\nBusiness name: ')
    .plant('company', co)
    .add('\nEmployer Identification Number (EIN): ')
    .plant('id', g.ein())
    .add('\nSocial Security Number: ')
    .plant('id', g.ssn(1))
    .add('\nDate of Birth: ')
    .plant('dob', g.dob())
    .add("\nDriver's License No: ")
    .plant('id', `${g.letters(1)}${g.digits(3)}-${g.digits(4)}-${g.digits(4)}`)
    .add('\nMailing Address: ')
    .plant('address', g.poBox())
    .add('\nEmail: ')
    .plant('contact', g.email(p))
    .add('\tCell: ')
    .plant('contact', g.usPhone())
    .add('\n\nDirect deposit\nBank name: ')
    .plant('company', 'Tidewater Federal Credit Union')
    .add('\nRouting Number: ')
    .plant('account', g.aba())
    .add('\nAccount Number: ')
    .plant('account', `${g.digits(4)} ${g.digits(4)} ${g.digits(4)}`)
    .add('\n\nInvoice terms: Net 30. Purchase order PO-2026-00418. Approved budget $48,000.\nForm W-9 (Rev. March 2024)\n');
  return { id: `us-onboarding-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

/** UK GP referral letter. */
function ukReferral(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const gp = g.westerner();
  const b = new Builder()
    .add('Riverside Surgery\nREFERRAL LETTER\n\nDate: ')
    .add(g.otherDate())
    .add('\n\nPatient: ')
    .plant('person', p)
    .add('\nNHS Number: ')
    .plant('medical', g.nhs())
    .add('\nHospital No: ')
    .plant('medical', `RX${g.digits(7)}`)
    .add('\nD.O.B.: ')
    .plant('dob', g.dob())
    .add('\nNational Insurance No: ')
    .plant('id', g.ukNi())
    .add('\nAddress: ')
    .plant('address', g.ukAddress())
    .add('\nTel: ')
    .plant('contact', g.ukPhone())
    .add('\n\nDear Colleague,\nThank you for seeing this patient, who has had chest pain on exertion for 3 weeks. ECG showed sinus rhythm, rate 72. Blood pressure 148/92.\nCurrent medication: ramipril 5 mg once daily.\n\nYours sincerely,\n\nDr ')
    .plant('person', gp)
    .add('\nGeneral Practitioner\n');
  return { id: `uk-referral-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

/** Indian hospital bill with insurance (cashless) details. */
function inHospitalBill(g: Gen, i: number): SmartDoc {
  const p = `${g.pick(IN_FIRST)} ${g.pick(IN_LAST)}`;
  const insurer = g.pick(INSURERS.slice(2));
  const b = new Builder()
    .plant('company', g.pick(['Sahyadri Care Hospitals Pvt. Ltd.', 'Kaveri Multispeciality Hospital']))
    .add('\nFINAL BILL\n\nPatient Name: ')
    .plant('person', p)
    .add('\tUHID: ')
    .plant('medical', `KH${g.digits(8)}`)
    .add('\nIP No: ')
    .plant('medical', `IP/26/${g.digits(5)}`)
    .add('\tBed: 304-B\nAge/Sex: 52 Y / M\tDate of Birth: ')
    .plant('dob', g.dob())
    .add('\nMobile: ')
    .plant('contact', g.inMobile())
    .add('\nAddress: ')
    .plant('address', g.inAddress())
    .add('\nTPA / Insurer: ')
    .plant('company', insurer)
    .add('\nPolicy No: ')
    .plant('account', `P/${g.digits(6)}/01/2026/${g.digits(6)}`)
    .add('\tClaim ID: ')
    .plant('account', `CL${g.digits(9)}`)
    .add('\nAadhaar: ')
    .plant('id', g.aadhaar())
    .add(`\n\nRoom charges 4 days\t18,000.00\nPharmacy\t7,412.50\nLaboratory (CBC, LFT)\t2,350.00\nGST @ 5%\t1,388.13\nNet payable\t29,150.63\nBill No: HB/2026/${g.digits(5)}\tBill date: ${g.otherDate()}\n`);
  return { id: `in-hospital-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

/** An email thread with unlabelled names and companies in running text. */
function emailThread(g: Gen, i: number): SmartDoc {
  const a = g.westerner();
  const c = g.person();
  const co1 = g.pick(COMPANIES.slice(0, 9));
  const co2 = g.pick(COMPANIES.slice(9));
  const b = new Builder()
    .add('From: ')
    .plant('person', a)
    .add(' <')
    .plant('contact', g.email(a))
    .add('>\nSent: Tuesday, 3 November 2026 09:14\nSubject: Renewal and onboarding\n\nHi team,\n\nI spoke with ')
    .plant('person', c)
    .add(' from ')
    .plant('company', co1)
    .add(' this morning. They are moving their payroll to ')
    .plant('company', co2)
    .add(' in January. You can reach them on ')
    .plant('contact', g.r() < 0.5 ? g.usPhone() : g.ukPhone())
    .add('.\nThe quote came to $12,400 per year for 85 seats, and the Q3 Roadmap review is on Friday.\nPlease send the signed NDA to Legal before the Board Meeting.\n\nThanks,\n')
    .plant('person', a.split(' ')[0])
    .add('\n');
  return { id: `email-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

/** A services contract between a company and an individual. */
function contract(g: Gen, i: number): SmartDoc {
  const co = g.pick(COMPANIES.slice(0, 9));
  const p = g.person();
  const witness = g.westerner();
  const b = new Builder()
    .add('CONSULTING AGREEMENT\n\nThis Consulting Agreement (the "Agreement") is entered into as of January 5, 2027 by and between ')
    .plant('company', co)
    .add(', a Delaware corporation (the "Company"), and ')
    .plant('person', p)
    .add(', an individual residing at ')
    .plant('address', g.usAddress(false))
    .add(' (the "Consultant").\n\n1. Services. The Consultant shall provide the services described in Exhibit A.\n2. Fees. The Company shall pay $175 per hour, invoiced monthly.\n3. Term. This Agreement continues for 12 months.\n\nIN WITNESS WHEREOF, the parties have signed below.\n\nCompany: ')
    .plant('company', co)
    .add('\nBy: ')
    .plant('person', witness)
    .add('\nTitle: Chief Operating Officer\n\nConsultant: ')
    .plant('person', p)
    .add('\nSSN/TIN: ')
    .plant('id', g.r() < 0.5 ? g.ssn(0) : g.itin())
    .add('\n');
  return { id: `contract-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

/** Indian life insurance policy schedule. */
function inPolicy(g: Gen, i: number): SmartDoc {
  const p = `${g.pick(IN_FIRST)} ${g.pick(IN_LAST)}`;
  const nominee = `${g.pick(IN_FIRST)} ${g.pick(IN_LAST)}`;
  const b = new Builder()
    .plant('company', 'Evergreen Life Assurance Co.')
    .add('\nPOLICY SCHEDULE\n\nPolicyholder: ')
    .plant('person', p)
    .add('\nPolicy Number: ')
    .plant('account', g.digits(9))
    .add('\nDate of Birth of Life Assured: ')
    .plant('dob', g.dob())
    .add('\nPAN: ')
    .plant('id', g.pan())
    .add('\nNominee: ')
    .plant('person', nominee)
    .add(' (Spouse)\nRegistered Mobile: ')
    .plant('contact', g.inMobile())
    .add('\nEmail ID: ')
    .plant('contact', g.email(p))
    .add('\nCorrespondence Address: ')
    .plant('address', g.inAddress())
    .add('\nBank A/c No: ')
    .plant('account', g.digits(14))
    .add(`\n\nPlan: Term Assure Plus (UIN 512N314V02)\nSum assured: Rs 1,00,00,000\nAnnual premium: Rs 14,868 (incl. GST)\nPolicy term: 30 years\tPremium due date: 15/03\nAgent code: 0048213\n`);
  return { id: `in-policy-${i}`, set: 'dev', text: b.text, planted: b.planted };
}

// ---------------------------------------------------------------- held-out set

/** Lab report, two columns, labels in capitals. */
function labReport(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const ref = g.westerner();
  const b = new Builder()
    .plant('company', g.pick(['Kestrel Diagnostics Inc.', 'Pathcare Labs Pvt. Ltd.', 'Quantum Clinical Laboratories LLC']))
    .add('\nLABORATORY REPORT\n\nPATIENT: ')
    .plant('person', p.toUpperCase())
    .add('\tACCESSION #: ')
    .plant('medical', `A${g.digits(2)}-${g.digits(6)}`)
    .add('\nDOB: ')
    .plant('dob', g.dob())
    .add('\tMED REC #: ')
    .plant('medical', `${g.digits(3)}-${g.digits(3)}-${g.digits(3)}`)
    .add('\nREFERRING MD: ')
    .plant('person', ref)
    .add('\tCOLLECTED: ')
    .add(g.otherDate())
    .add(' 07:42\nPHONE: ')
    .plant('contact', g.usPhone())
    .add(`\n\nTEST\tRESULT\tFLAG\tREFERENCE\nGlucose, fasting\t112 mg/dL\tH\t70-99\nCreatinine\t0.91 mg/dL\t\t0.57-1.00\nTSH\t2.140 uIU/mL\t\t0.450-4.500\nSpecimen received in good condition. CLIA 05D2051234.\n`);
  return { id: `lab-${i}`, set: 'heldout', text: b.text, planted: b.planted };
}

/** A tenancy reference letter (UK), mostly running text. */
function tenancyReference(g: Gen, i: number): SmartDoc {
  const tenant = g.person();
  const agent = g.westerner();
  const b = new Builder()
    .add('To whom it may concern,\n\nI am writing to confirm that ')
    .plant('person', tenant)
    .add(' (date of birth ')
    .plant('dob', g.dob())
    .add(') has rented ')
    .plant('address', g.ukAddress())
    .add(' from us since March 2022. Rent of £1,450 per month has always been paid on time from their account with ')
    .plant('company', g.pick(['Albion Building Society', 'Bluefield Analytics Ltd', 'Halvorsen Logistics GmbH']))
    .add(' (sort code ')
    .plant('account', `${g.digits(2)}-${g.digits(2)}-${g.digits(2)}`)
    .add(', account number ')
    .plant('account', g.digits(8))
    .add(').\nTheir National Insurance number is ')
    .plant('id', g.ukNi())
    .add('.\n\nPlease call me on ')
    .plant('contact', g.ukPhone())
    .add(' or write to ')
    .plant('contact', g.email(agent))
    .add(' if you need anything else.\n\nKind regards,\n')
    .plant('person', agent)
    .add('\nLettings Manager, ')
    .plant('company', 'Castlegate Property Management Ltd')
    .add('\nCompany registration 08123456. VAT registered.\n');
  return { id: `tenancy-${i}`, set: 'heldout', text: b.text, planted: b.planted };
}

/** A US health insurance card read as text (front and back). */
function insuranceCard(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const b = new Builder()
    .plant('company', g.pick(['Harborview Health Plan, Inc.', 'Brightline Mutual Insurance Company']))
    .add('\nPPO\nMember: ')
    .plant('person', p.toUpperCase())
    .add('\nMember ID ')
    .plant('account', `${g.letters(3)}${g.digits(9)}`)
    .add('\nGroup # ')
    .plant('account', g.digits(6))
    .add('\nRxBIN 610014  RxPCN MEDDPRIME\nPCP Copay $25  Specialist $50  ER $250\nMedicare Beneficiary ID: ')
    .plant('medical', g.mbi())
    .add('\nMember services ')
    .plant('contact', '1-800-555-0199')
    .add('\nSubmit claims to ')
    .plant('address', 'PO Box 30555, Salt Lake City, UT 84130')
    .add('\n');
  return { id: `ins-card-${i}`, set: 'heldout', text: b.text, planted: b.planted };
}

/** An Indian salary certificate / HR letter with landline numbers. */
function inHrLetter(g: Gen, i: number): SmartDoc {
  const p = `${g.pick(IN_FIRST)} ${g.pick(IN_LAST)}`;
  const hr = `${g.pick(IN_FIRST)} ${g.pick(IN_LAST)}`;
  const co = g.pick(['Meridian Software Solutions Pvt Ltd', 'Aranya Agro Industries Ltd.', 'Bharosa Finance Private Limited']);
  const b = new Builder()
    .plant('company', co)
    .add('\nRegd. office: ')
    .plant('address', g.inAddress())
    .add('\nTel: ')
    .plant('contact', g.inLandline())
    .add('\n\nTO WHOMSOEVER IT MAY CONCERN\n\nThis is to certify that Mr. ')
    .plant('person', p)
    .add(', Employee Code ')
    .plant('account', `MSS${g.digits(5)}`)
    .add(', born on ')
    .plant('dob', g.dob())
    .add(', has been working with us as Senior Engineer since 1 July 2019. His gross annual salary is Rs 18,40,000.\nHis salary is credited to account no. ')
    .plant('account', g.digits(12))
    .add(' with ')
    .plant('company', g.pick(['Bharosa Co-operative Bank Ltd.', 'Sahyog Urban Co-op Bank Ltd']))
    .add('. His PAN is ')
    .plant('id', g.pan())
    .add(' and UAN is ')
    .plant('account', g.digits(12))
    .add('.\n\nFor ')
    .plant('company', co)
    .add('\n\n')
    .plant('person', hr)
    .add('\nHead - Human Resources\n')
    .plant('contact', g.email(hr))
    .add('\nDate: ')
    .add(g.otherDate())
    .add('\n');
  return { id: `in-hr-${i}`, set: 'heldout', text: b.text, planted: b.planted };
}

/** A clinic intake form with a Canadian patient and an emergency contact. */
function intakeForm(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const ec = g.person();
  const b = new Builder()
    .add('PATIENT INTAKE FORM\n\nLast name, First name: ')
    .plant('person', `${p.split(' ').slice(-1)[0]}, ${p.split(' ')[0]}`)
    .add('\nBirthdate: ')
    .plant('dob', g.dob())
    .add('\nSIN: ')
    .plant('id', g.sin())
    .add('\nPatient ID: ')
    .plant('medical', `PT-${g.digits(6)}`)
    .add('\nHome address: ')
    .plant('address', g.usAddress(false))
    .add('\nE-mail: ')
    .plant('contact', g.email(p))
    .add('\nEmergency contact: ')
    .plant('person', ec)
    .add(', ')
    .plant('contact', g.usPhone())
    .add('\nEmployer: ')
    .plant('company', g.pick(COMPANIES.slice(0, 9)))
    .add('\nPrimary insurance: ')
    .plant('company', g.pick(INSURERS))
    .add('\tPolicy ID: ')
    .plant('account', `${g.letters(2)}${g.digits(8)}`)
    .add('\nCard on file: ')
    .plant('account', g.card())
    .add('\n\nAllergies: penicillin. Current pain level (0-10): 4. Visit reason: annual physical.\nI consent to treatment. Form version 7.1\n');
  return { id: `intake-${i}`, set: 'heldout', text: b.text, planted: b.planted };
}


// ---------------------------------------------------------------- blind set

/** A US pharmacy receipt and prescription label. */
function pharmacyLabel(g: Gen, i: number): SmartDoc {
  const p = g.person();
  const prescriber = g.westerner();
  const b = new Builder()
    .plant('company', g.pick(['Cardinal Way Pharmacy LLC', 'Rexford Drug Co.', 'Bluebonnet Pharmacy, Inc.']))
    .add('\n')
    .plant('address', g.usAddress(false))
    .add('\nPh: ')
    .plant('contact', g.usPhone())
    .add('\n\nRx# 7741203   Filled: ')
    .add(g.otherDate())
    .add('\nFor: ')
    .plant('person', p)
    .add('   DOB ')
    .plant('dob', g.dob())
    .add('\nPrescriber: Dr. ')
    .plant('person', prescriber)
    .add('\nMetformin 500 mg tablets, qty 60. Take 1 tablet by mouth twice daily with meals.\nRefills: 3   NDC 00093-1048-01\nCopay: $10.00   Insurance paid: $32.17\nPlan member #: ')
    .plant('account', `${g.letters(2)}${g.digits(9)}`)
    .add('\nPatient account: ')
    .plant('medical', g.digits(7))
    .add('\n');
  return { id: `pharmacy-${i}`, set: 'blind', text: b.text, planted: b.planted };
}

/** An Indian home loan sanction letter, mostly prose. */
function loanSanction(g: Gen, i: number): SmartDoc {
  const p = `${g.pick(IN_FIRST)} ${g.pick(IN_LAST)}`;
  const co = `${g.pick(IN_FIRST)} ${g.pick(IN_LAST)}`;
  const b = new Builder()
    .plant('company', 'Bharosa Finance Private Limited')
    .add('\nSanction Letter\nRef: BFPL/HL/2026/')
    .add(g.digits(5))
    .add('\nDate: ')
    .add(g.otherDate())
    .add('\n\nTo,\n')
    .plant('person', p)
    .add('\n')
    .plant('address', g.inAddress())
    .add('\n\nDear Sir/Madam,\nWe are pleased to sanction a home loan of Rs 45,00,000 to you, with ')
    .plant('person', co)
    .add(' as co-applicant. Your loan account number will be ')
    .plant('account', g.digits(12))
    .add('. EMIs will be debited by NACH from your savings account ')
    .plant('account', g.digits(14))
    .add('. Please quote your PAN ')
    .plant('id', g.pan())
    .add(' and Aadhaar ')
    .plant('id', g.aadhaar())
    .add(' in all correspondence. For queries call ')
    .plant('contact', g.inMobile())
    .add(' or email ')
    .plant('contact', g.email(p))
    .add('.\nRate of interest: 8.65% p.a. (floating). Tenure: 240 months. Processing fee: Rs 5,900.\n\nYours faithfully,\nFor ')
    .plant('company', 'Bharosa Finance Private Limited')
    .add('\n\nAuthorised Signatory\n');
  return { id: `loan-${i}`, set: 'blind', text: b.text, planted: b.planted };
}

/** An Australian medical certificate (formats the rules were never written for). */
function auCertificate(g: Gen, i: number): SmartDoc {
  const p = g.westerner();
  const gp = g.westerner();
  const b = new Builder()
    .plant('company', 'Harbourside Family Medical Centre')
    .add('\nMEDICAL CERTIFICATE\n\nThis is to certify that I examined ')
    .plant('person', p)
    .add(' of ')
    .plant('address', `${g.int(1, 300)} ${g.pick(['George Street', 'Pitt Street', 'Bourke Street'])}, ${g.pick(['Sydney NSW 2000', 'Melbourne VIC 3000'])}`)
    .add(' on ')
    .add(g.otherDate())
    .add('.\nMedicare No: ')
    .plant('medical', `${g.int(2, 6)}${g.digits(3)} ${g.digits(5)} ${g.int(1, 9)}`)
    .add('\nDate of birth: ')
    .plant('dob', g.dob())
    .add('\nIn my opinion the patient is unfit for work from 14/12/2026 to 18/12/2026 inclusive.\n\nDr ')
    .plant('person', gp)
    .add('\nProvider No: ')
    .plant('medical', `${g.digits(6)}${g.letters(1)}${g.letters(1)}`)
    .add('\nPhone: ')
    .plant('contact', `(02) ${g.digits(4)} ${g.digits(4)}`)
    .add('\n');
  return { id: `au-cert-${i}`, set: 'blind', text: b.text, planted: b.planted };
}

/** An HR email about a new hire, names and IDs in running text. */
function hrEmail(g: Gen, i: number): SmartDoc {
  const hire = g.person();
  const mgr = g.westerner();
  const b = new Builder()
    .add('Subject: New joiner paperwork\n\nHi ')
    .plant('person', mgr.split(' ')[0])
    .add(',\n\n')
    .plant('person', hire)
    .add(' starts on Monday in the Finance team. Their SSN is ')
    .plant('id', g.ssn(0))
    .add(' and their date of birth is ')
    .plant('dob', g.dob())
    .add('. They live at ')
    .plant('address', g.usAddress(false))
    .add(' and can be reached at ')
    .plant('contact', g.usPhone())
    .add('. Payroll will go to account ')
    .plant('account', g.digits(10))
    .add(' at ')
    .plant('company', g.pick(['Tidewater Federal Credit Union', 'Granite Peak Bank']))
    .add('. Their previous employer was ')
    .plant('company', g.pick(COMPANIES.slice(0, 9)))
    .add('.\nThe laptop order is PO-55102 and the badge request is ticket 88213.\n\nThanks,\n')
    .plant('person', g.westerner())
    .add('\nPeople Operations\n');
  return { id: `hr-email-${i}`, set: 'blind', text: b.text, planted: b.planted };
}

/** A court notice: parties, a case number and an attorney block. */
function courtNotice(g: Gen, i: number): SmartDoc {
  const plaintiff = g.person();
  const atty = g.westerner();
  const co = g.pick(COMPANIES.slice(0, 9));
  const b = new Builder()
    .add('IN THE CIRCUIT COURT OF COOK COUNTY, ILLINOIS\n\n')
    .plant('person', plaintiff.toUpperCase())
    .add(',\n\tPlaintiff,\nv.\t\tCase No. 2026-L-0')
    .add(g.digits(5))
    .add('\n')
    .plant('company', co.toUpperCase())
    .add(',\n\tDefendant.\n\nNOTICE OF MOTION\n\nPlease take notice that on January 12, 2027 at 9:30 a.m., counsel will appear before the Honorable Judge presiding in Courtroom 2308.\n\n')
    .plant('person', atty)
    .add('\nAttorney for Plaintiff\nARDC No. ')
    .plant('id', g.digits(7))
    .add('\n')
    .plant('address', g.usAddress(true))
    .add('\n')
    .plant('contact', g.usPhone())
    .add('\n')
    .plant('contact', g.email(atty))
    .add('\n');
  return { id: `court-${i}`, set: 'blind', text: b.text, planted: b.planted };
}

const BLIND = [pharmacyLabel, loanSanction, auCertificate, hrEmail, courtNotice];

const DEV = [usDischarge, usClaimLetter, usOnboarding, ukReferral, inHospitalBill, emailThread, contract, inPolicy];
const HELDOUT = [labReport, tenancyReference, insuranceCard, inHrLetter, intakeForm];

/** 80 dev documents, 50 held-out and 50 blind ones: 10 of each kind. */
export function smartCorpus(): SmartDoc[] {
  const docs: SmartDoc[] = [];
  for (let i = 0; i < 10; i++) {
    DEV.forEach((make, k) => docs.push(make(makeGen(5000 + i * 37 + k), i)));
    HELDOUT.forEach((make, k) => docs.push(make(makeGen(9000 + i * 41 + k), i)));
    BLIND.forEach((make, k) => docs.push(make(makeGen(13000 + i * 43 + k), i)));
  }
  return docs;
}
