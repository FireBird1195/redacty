/**
 * A made-up set of Indian documents for scoring detection: payslips, bank
 * statements, rental agreements, offer letters and KYC forms, each with the
 * private details it plants (what should be found) and decoys (what should
 * not: amounts, invoice numbers, pay dates, shops and streets named after
 * people).
 *
 * Every person, number and address here is invented by a seeded random
 * generator. Numbers pass the same format and checksum rules real ones do,
 * because that's what the detector checks; they are not anyone's.
 */
import { luhnValid, verhoeffValid } from '../../src/detect/validators';
import heldout from './heldout-names.json';

export type Kind = 'company' | 'name' | 'pan' | 'aadhaar' | 'phone_in' | 'email' | 'account_id' | 'ifsc' | 'upi' | 'dob' | 'credit_card' | 'address' | 'passport' | 'voter_id' | 'driving_licence';

export interface Planted {
  kind: Kind;
  start: number;
  end: number;
}

export interface Doc {
  id: string;
  text: string;
  planted: Planted[];
}

/** Small deterministic random generator (mulberry32), so the set is the same on every run. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Rohan', 'Priya', 'Arjun', 'Ananya', 'Vikram', 'Sneha', 'Imran', 'Fatima', 'Gurpreet', 'Harpreet', 'Karthik', 'Lakshmi', 'Joseph', 'Anjali', 'Rahul', 'Kavya', 'Siddharth', 'Meera', 'Arnab', 'Nikhil'];
const LAST = ['Mehta', 'Nair', 'Reddy', 'Sharma', 'Kulkarni', 'Iyer', 'Shaikh', 'Khan', 'Kaur', 'Singh', 'Menon', 'Banerjee', 'Varghese', 'Deshpande', 'Patel', 'Gupta', 'Rao', 'Joshi', 'Pillai', 'Chatterjee'];
const CITY = ['Pune', 'Mumbai', 'Bengaluru', 'Chennai', 'Kolkata', 'Hyderabad', 'Jaipur', 'Kochi', 'Lucknow', 'Indore'];
// Names the name list doesn't have and the name model never saw in training
// (see scripts/name-model/train.py), capitalised.
const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const NEW_FIRST = heldout.given.map(cap);
const NEW_LAST = heldout.surnames.map(cap);
// Capitalised words that are not people: places, firms, headings.
const PLACES = ['Hinjewadi Phase', 'Navi Mumbai', 'Andheri East', 'Pimpri Chinchwad', 'Salt Lake', 'Banjara Hills', 'Koramangala', 'Vile Parle', 'Jubilee Hills', 'Bajaj Finserv', 'Tata Motors', 'Godrej Properties', 'Bandra Kurla', 'Malviya Nagar', 'Ghatkopar West', 'Thane West', 'Whitefield', 'Powai Lake', 'Sadashiv Peth', 'Rajajinagar'];
const SHOPS = ['Kiran Kumar Motors', 'Sharma Tea Stall', 'Lakshmi Textiles', 'Gandhi Nagar', 'Patel Road', 'Asha Kiran Hospital', 'Nehru Place'];

// Which of the shop and place names above are businesses. Since Redacty
// suggests company names too, these are things to find, not decoys.
const BUSINESSES = new Set(['Kiran Kumar Motors', 'Sharma Tea Stall', 'Lakshmi Textiles', 'Asha Kiran Hospital', 'Bajaj Finserv', 'Tata Motors', 'Godrej Properties']);
const isBusiness = (s: string) => BUSINESSES.has(s) || BUSINESSES.has(s.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase())) || / (?:Pvt\.? Ltd\.?|Couriers|Interiors|Sports Club|Co-operative Bank)$/.test(s);

class Builder {
  text = '';
  planted: Planted[] = [];
  add(s: string) {
    this.text += s;
    return this;
  }
  /** A business name is planted as a company; a place ("Patel Road") is just text. */
  org(value: string) {
    return isBusiness(value) ? this.plant('company', value) : this.add(value);
  }
  plant(kind: Kind, value: string) {
    this.planted.push({ kind, start: this.text.length, end: this.text.length + value.length });
    this.text += value;
    return this;
  }
}

function makeGen(seed: number) {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join('');
  const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + Math.floor(r() * 26))).join('');
  const name = () => `${pick(FIRST)} ${pick(LAST)}`;
  const pan = (surname: string) => `${letters(3)}P${surname[0].toUpperCase()}${digits(4)}${letters(1)}`;
  const aadhaar = () => {
    for (;;) {
      const body = `${2 + Math.floor(r() * 8)}${digits(10)}`;
      for (let d = 0; d < 10; d++) {
        const full = body + d;
        if (verhoeffValid(full) && !/^(\d)\1+$/.test(full)) return `${full.slice(0, 4)} ${full.slice(4, 8)} ${full.slice(8)}`;
      }
    }
  };
  const card = () => {
    const body = `4${digits(14)}`;
    for (let d = 0; d < 10; d++) if (luhnValid(body + d)) return (body + d).replace(/(\d{4})(?=\d)/g, '$1 ');
    return '';
  };
  const phone = () => {
    const d = `${6 + Math.floor(r() * 4)}${digits(9)}`;
    return pick([d, `+91 ${d.slice(0, 5)} ${d.slice(5)}`, `${d.slice(0, 5)}-${d.slice(5)}`]);
  };
  const ifsc = () => `${pick(['HDFC', 'ICIC', 'SBIN', 'UTIB', 'KKBK'])}0${digits(6)}`;
  const dob = () => `${String(1 + Math.floor(r() * 28)).padStart(2, '0')}/${String(1 + Math.floor(r() * 12)).padStart(2, '0')}/${1965 + Math.floor(r() * 40)}`;
  const address = () => `${1 + Math.floor(r() * 300)}, ${pick(['Lake View', 'Green Park', 'Shanti Kunj', 'Sai Residency'])}, ${pick(CITY)} ${4 + Math.floor(r() * 5)}${digits(5)}`;
  return { r, pick, digits, letters, name, pan, aadhaar, card, phone, ifsc, dob, address };
}

function payslip(g: ReturnType<typeof makeGen>, i: number): Doc {
  const n = g.name();
  const b = new Builder()
    .org('Kettle Systems Pvt. Ltd.')
    .add('\nPayslip for November 2026\n')
    .add('Employee name: ').plant('name', n)
    .add('\tEmployee ID: ').plant('account_id', `KS-${g.digits(5)}`)
    .add('\nDate of birth: ').plant('dob', g.dob())
    .add('\tPAN: ').plant('pan', g.pan(n.split(' ')[1]))
    .add('\nUAN: ').plant('account_id', g.digits(12))
    .add('\tBank account no: ').plant('account_id', g.digits(14))
    .add('\nIFSC: ').plant('ifsc', g.ifsc())
    .add(`\tPay date: 30/11/2026\nBasic 76,000\tProvident fund 9,120\nHouse rent allowance 30,400\tProfessional tax 200\nNet pay: INR 1,29,067\nInvoice INV-2026-${g.digits(4)}\nPage 1 of 1\n`);
  return { id: `payslip-${i}`, text: b.text, planted: b.planted };
}

function statement(g: ReturnType<typeof makeGen>, i: number): Doc {
  const holder = g.name();
  const payee = g.name().toUpperCase();
  const handle = payee.split(' ')[0].toLowerCase();
  const b = new Builder()
    .org('Bharosa Co-operative Bank')
    .add('\nAccount statement: 1 January to 31 March 2026\n')
    .add('Customer name: ').plant('name', holder)
    .add('\tAccount no: ').plant('account_id', g.digits(12))
    .add('\nMobile: ').plant('phone_in', g.phone())
    .add('\tIFSC: ').plant('ifsc', g.ifsc())
    .add('\nEmail: ').plant('email', `${holder.split(' ')[0].toLowerCase()}.${g.digits(2)}@example.com`)
    .add('\nAddress: ').plant('address', g.address())
    .add(`\n01/01\tOpening balance\t\t64,250.00\n02/01\tUPI/DR/${g.digits(6)}/`)
    .plant('name', payee)
    .add(`\t2,000.00\n05/01\tUPI/CR/${g.digits(6)}/`)
    .plant('upi', `${handle}${g.digits(2)}@okaxis`)
    .add('\t500.00\n09/01\tPOS/')
    .org(g.pick(SHOPS).toUpperCase())
    .add(`\t20.00\n31/03\tINTEREST CREDITED\t0.67\nCheque no ${g.digits(6)}\n`);
  return { id: `statement-${i}`, text: b.text, planted: b.planted };
}

function agreement(g: ReturnType<typeof makeGen>, i: number): Doc {
  const owner = g.name();
  const tenant = g.name();
  const b = new Builder()
    .add('RENT AGREEMENT\nThis agreement is made on 1 December 2026 between ')
    .plant('name', owner)
    .add(', residing at ')
    .plant('address', g.address())
    .add(', hereinafter the Owner, and ')
    .plant('name', tenant)
    .add(' (Aadhaar ')
    .plant('aadhaar', g.aadhaar())
    .add('), hereinafter the Tenant.\nThe flat is near ')
    .org(g.pick(SHOPS))
    .add(`. Rent is Rs 18,500 per month, due by the 5th. Deposit Rs 50,000.\nThe Tenant can be reached on `)
    .plant('phone_in', g.phone())
    .add('.\nWitness: ')
    .plant('name', g.name())
    .add('\n');
  return { id: `agreement-${i}`, text: b.text, planted: b.planted };
}

function offer(g: ReturnType<typeof makeGen>, i: number): Doc {
  const n = g.name();
  const b = new Builder()
    .org(`${g.pick(SHOPS)} Pvt Ltd`)
    .add(`\nRef: HR/2026/${g.digits(3)}\nDate: 2 December 2026\n\nDear `)
    .plant('name', n)
    .add(',\nWe are pleased to offer you the role of Senior Associate at a CTC of 18,40,000 per year. Please reply to ')
    .plant('email', `${n.split(' ')[0].toLowerCase()}@example.org`)
    .add(' or call ')
    .plant('phone_in', g.phone())
    .add('.\nYour joining date is 4 January 2027. Report to the Annual Leave Policy desk.\nCorporate card on file: ')
    .plant('credit_card', g.card())
    .add('\nRegards,\nHuman Resources\n');
  return { id: `offer-${i}`, text: b.text, planted: b.planted };
}

function kyc(g: ReturnType<typeof makeGen>, i: number): Doc {
  const n = g.name();
  const father = g.name();
  const b = new Builder()
    .add('KYC FORM\nFull name: ')
    .plant('name', n)
    .add("\nFather's name: ")
    .plant('name', father)
    .add('\nDOB: ')
    .plant('dob', g.dob())
    .add('\nPAN: ')
    .plant('pan', g.pan(n.split(' ')[1]))
    .add('\nAadhaar: ')
    .plant('aadhaar', g.aadhaar())
    .add('\nPassport no: ')
    .plant('passport', `${g.pick(['J', 'K', 'M', 'N', 'P', 'R', 'S', 'T'])}${1 + Math.floor(g.r() * 9)}${g.digits(5)}${1 + Math.floor(g.r() * 9)}`)
    .add('\nVoter ID: ')
    .plant('voter_id', `${g.letters(3)}${g.digits(7)}`)
    .add('\nDriving licence: ')
    .plant('driving_licence', `MH12 ${2000 + Math.floor(g.r() * 20)}${g.digits(7)}`)
    .add('\nPermanent address: ')
    .plant('address', g.address())
    .add('\nForm version 3.2, 12 pages, submitted 03/12/2026\n');
  return { id: `kyc-${i}`, text: b.text, planted: b.planted };
}

/**
 * Minutes of a housing society meeting: names with no label next to them,
 * none of them fully on the name list, among place and company names.
 */
function minutes(g: ReturnType<typeof makeGen>, i: number): Doc {
  const known = () => g.pick(FIRST);
  const people = [
    `${known()} ${g.pick(NEW_LAST)}`,
    `${g.pick(NEW_FIRST)} ${g.pick(LAST)}`,
    `${g.pick(NEW_FIRST)} ${g.pick(NEW_LAST)}`,
    `${known()} ${g.pick(NEW_LAST)}`,
  ];
  const b = new Builder()
    .add('MINUTES OF THE SOCIETY MEETING\nVenue: Clubhouse, ')
    .org(g.pick(PLACES))
    .add(`, ${g.pick(CITY)}\nPresent: `)
    .plant('name', people[0])
    .add(', ')
    .plant('name', people[1])
    .add(' and ')
    .plant('name', people[2])
    .add(`.\nThe meeting was chaired by `)
    .plant('name', people[3])
    .add('. The Annual Maintenance Charges were approved. Parking near ')
    .org(g.pick(PLACES))
    .add(' and ')
    .org(g.pick(PLACES))
    .add(' was discussed.\nThe next meeting is at ')
    .org(`${g.pick(PLACES)} Sports Club`)
    .add(' on Monday. Quotes from ')
    .org(`${g.pick(PLACES)} Interiors`)
    .add(' and ')
    .org(g.pick(SHOPS))
    .add(' were noted.\n');
  return { id: `minutes-${i}`, text: b.text, planted: b.planted };
}

// Real PIN codes with a locality, town and state they belong to (India
// Post's public list). They name an area, not anyone.
const PIN_PLACES: [string, string, string, string][] = [
  ['411038', 'Kothrud', 'Pune', 'Maharashtra'],
  ['560034', 'Koramangala', 'Bengaluru', 'Karnataka'],
  ['400703', 'Vashi', 'Navi Mumbai', 'Maharashtra'],
  ['110017', 'Malviya Nagar', 'New Delhi', 'Delhi'],
  ['600040', 'Anna Nagar', 'Chennai', 'Tamil Nadu'],
  ['500034', 'Banjara Hills', 'Hyderabad', 'Telangana'],
  ['226010', 'Gomti Nagar', 'Lucknow', 'Uttar Pradesh'],
  ['380015', 'Manekbag', 'Ahmedabad', 'Gujarat'],
  ['682024', 'Edapally', 'Kochi', 'Kerala'],
  ['751007', 'Saheed Nagar', 'Bhubaneswar', 'Odisha'],
  ['641004', 'Peelamedu', 'Coimbatore', 'Tamil Nadu'],
  ['700091', 'Salt Lake', 'Kolkata', 'West Bengal'],
];

/**
 * A courier note: an address with no label, found only by its PIN code,
 * written as a block, on one line, or with the town left out. Other
 * six-digit numbers that happen to be real PIN codes (an order number, a
 * batch) must not be flagged.
 */
function letter(g: ReturnType<typeof makeGen>, i: number): Doc {
  const [pin, locality, city, state] = g.pick(PIN_PLACES);
  const house = `${g.pick(['Flat', 'B-', 'C-', 'House No. '])}${1 + Math.floor(g.r() * 400)}`.replace(/(Flat)(\d)/, '$1 $2');
  const building = g.pick(['Shanti Kunj', 'Sai Residency', 'Lake View Apartments', 'Green Park Society']);
  const street = g.pick(['Lane 4', '2nd Cross Road', 'MG Road', 'Station Road']);
  const decoyPin = g.pick(PIN_PLACES)[0];
  const blocks = [
    `${house}, ${building},\n${street}, ${locality},\n${city}, ${state} ${pin}`,
    `${house}, ${building}, ${street}, ${locality}, ${city} - ${pin}`,
    `${house}, ${building},\nNear ${street}, ${pin}`,
  ];
  const b = new Builder()
    .org(`${g.pick(SHOPS)} Couriers`)
    .add(`\nConsignment note\nDate: 4 December 2026\nOrder no ${decoyPin}\nTo,\n`)
    .plant('name', g.name())
    .add('\n')
    .plant('address', blocks[i % 3])
    .add('\nPhone: ')
    .plant('phone_in', g.phone())
    .add(`\nContents: 2 books, 1 charger. Batch ${g.pick(PIN_PLACES)[0]} cleared checks on 3 December.\nWeight 1.2 kg, charges Rs 1,840.\n`);
  return { id: `letter-${i}`, text: b.text, planted: b.planted };
}

/** 84 documents: 12 of each kind. */
export function corpus(): Doc[] {
  const docs: Doc[] = [];
  const makers = [payslip, statement, agreement, offer, kyc, minutes, letter];
  for (let i = 0; i < 12; i++) makers.forEach((make, k) => docs.push(make(makeGen(1000 + i * 10 + k), i)));
  return docs;
}
