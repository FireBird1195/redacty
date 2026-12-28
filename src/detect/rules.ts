/**
 * The detection rules: one regular expression per kind of private detail
 * (PAN, Aadhaar, cards, IBAN, UPI, phones, labelled names and dates...),
 * each with a validator that says how sure we are (checksum passed, format
 * only, or no). Order matters: more specific rules come first, so a demat
 * account isn't reported as a card number.
 *
 * Rules run on normalised page text (normalize.ts); match.ts turns each hit
 * back into a box on the page.
 */
import type { DetectionCategory, ValidationLevel } from '../types/detection';
import { findAddresses } from './addresses';
import { findCompanies, looksLikeCompany } from './companies';
import { EUROPEAN_ADDRESS, EUROPEAN_BIRTH_DATE, EUROPEAN_ID, EUROPEAN_NAME, EUROPEAN_PASSPORT } from './europeanLabels';
import { findGlobalNames, findLikelyNames } from './globalNames';
import { findHindiAddresses, HINDI_ACCOUNT_LABELS, HINDI_PHONE_LABELS, hindiLabelled } from './hindiDetails';
import { findHindiNames } from './hindiNames';
import { findIndianNames } from './indianNames';
import { findIntlAddresses, findStreetAddresses } from './intlAddresses';
import { GLOBAL_GIVEN, GLOBAL_SURNAMES } from './globalNameList';
import { GIVEN_NAMES as INDIAN_GIVEN, SURNAMES as INDIAN_SURNAMES } from './indianNameList';
import { nameScore } from './nameModel';
import { isRealPin } from './pincodes';
import { aadhaarValid, abaValid, gstinValid, hasDigits, ibanValid, luhnValid, nhsValid, PAN_HOLDER_TYPES, sinValid } from './validators';

/**
 * OCR confuses letters and digits that look alike. Where the format says a
 * position must be a digit (or a letter), we read the look-alike as such.
 */
const AS_DIGIT: Record<string, string> = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', i: '1', '|': '1', L: '1', Z: '2', z: '2', S: '5', s: '5', B: '8', G: '6', b: '6', T: '7', g: '9', q: '9' };
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G', '7': 'T', '4': 'A', '|': 'I' };
const toDigit = (c: string) => AS_DIGIT[c] ?? c;
const toLetter = (c: string) => (AS_LETTER[c] ?? c).toUpperCase();

/** Reads a 10-character OCR token as a PAN, fixing look-alikes by position. */
export function ocrPan(token: string): string | null {
  const t = token.replace(/\s/g, '');
  if (t.length !== 10) return null;
  // At least one real digit where the digits go, so a word like DISABILITY
  // (I, L, I, T read as 1117) is never taken for a PAN.
  if (!/\d/.test(t.slice(5, 9))) return null;
  const fixed = [...t].map((c, i) => (i >= 5 && i <= 8 ? toDigit(c) : toLetter(c))).join('');
  return new RegExp(`^[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z]\\d{4}[A-Z]$`).test(fixed) ? fixed : null;
}

/** Reads a 12-digit OCR token as an Aadhaar number, fixing look-alikes. */
export function ocrAadhaar(token: string): string | null {
  const raw = token.replace(/[\s-]/g, '');
  // Mostly real digits: look-alike letters fix a few misreads, not a whole word.
  if ((raw.match(/\d/g) ?? []).length < 8) return null;
  const fixed = [...raw].map(toDigit).join('');
  return /^\d{12}$/.test(fixed) && aadhaarValid(fixed) ? fixed : null;
}

/** Values that a more specific rule (PAN, GSTIN, Aadhaar) should claim, even when they follow an "Account" label. */
function isSpecificId(m: string): boolean {
  const t = m.replace(/\s/g, '');
  return new RegExp(`^[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z]\\d{4}[A-Z]$`).test(t) || gstinValid(t) || (/^\d{12}$/.test(t) && aadhaarValid(t));
}

/**
 * Detection rules: deterministic patterns plus validation, run locally.
 *
 * Regex in one line: a pattern language for text. \d is a digit, [A-Z] an
 * uppercase letter, {4} "exactly four", ? "optional", (?<!\d) "not preceded
 * by a digit". We use those lookarounds so a 12-digit Aadhaar isn't found
 * inside a longer number, for example.
 *
 * Priority decides overlaps: a 16-digit card number also contains things that
 * look like phone numbers, so card wins and the phone match is dropped.
 */
export interface Rule {
  category: DetectionCategory;
  pattern: RegExp;
  /** Returns the evidence level, or null to reject the match. */
  validate: (match: string) => ValidationLevel | null;
  priority: number;
  /**
   * For context rules: which capture group is the sensitive value. The rest of
   * the match is the label ("Date of Birth:") that must NOT be redacted.
   */
  group?: number;
  /** Only for text read by OCR, where letters are often misread (O/0, S/5, I/1). */
  ocrOnly?: boolean;
  /** Short evidence label shown on the suggestion, when the category's default would be wrong. */
  evidence?: string;
  /** Finds matches by code instead of `pattern`, for rules a regular expression can't express well. */
  find?: (text: string) => { start: number; end: number }[];
}

const MONTH_NAMES = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
// Also in capitals ("14 AUG 1995"), as on bank statements and passports.
const MONTHS = `${MONTH_NAMES}|${MONTH_NAMES.toUpperCase()}`;
const DATE = `\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})|\\d{1,2}(?:st|nd|rd|th)?(?: of)?[ /-](?:${MONTHS})\\.?,?[ /-]\\d{4}|(?:${MONTHS})\\.? \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}`;
// Spaces between the words are optional because OCR often merges them ("Dateof Birth").
const DOB_LABEL = `(?:D\\.? ?O\\.? ?B\\.?|(?:[Dd]ate|DATE|[Yy]ear|YEAR|[A-Z][A-Za-z]{1,3})[ .'’]?(?:of|OF)[ .'’]?(?:[Bb][il1]rth|BIRTH)|[Bb]irth ?[Dd]ate|BIRTH ?DATE|[Bb]irthday|BIRTHDAY|B'?day|[Bb]orn(?: on)?|BORN|जन्म ?(?:की ?)?(?:तिथि|तारीख|तारीख़|दिनांक|दिन))`;

/** True if the day exists in that month and year (30 April, 29 February only in leap years). */
function realDay(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const days = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= days[m - 1];
}

const MONTH_INDEX = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A real calendar date, year 1900-2100. Numeric dates may be day/month or month/day. */
export function plausibleDate(s: string): boolean {
  const inRange = (y: number) => y >= 1900 && y <= 2100;
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (numeric) {
    const [a, b] = [Number(numeric[1]), Number(numeric[2])];
    const yy = Number(numeric[3]);
    // Two-digit years: 30-99 are 1900s, 00-29 are 2000s.
    const year = numeric[3].length === 2 ? (yy >= 30 ? 1900 + yy : 2000 + yy) : yy;
    return inRange(year) && (realDay(year, b, a) || realDay(year, a, b));
  }
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (iso) return inRange(Number(iso[1])) && realDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const year = /(\d{4})$/.exec(s);
  if (!year || !inRange(Number(year[1]))) return false;
  // Month-name forms: "14 Aug 1995", "Aug 14, 1995".
  const month = MONTH_INDEX.findIndex((m) => s.toLowerCase().includes(m)) + 1;
  const day = /(?:^|\D)(\d{1,2})(?:st|nd|rd|th)?(?=\D)/.exec(s);
  return month > 0 && day ? realDay(Number(year[1]), month, Number(day[1])) : true;
}

/** Words that follow a "Name" label but are labels themselves, not names. */
const NOT_NAME_WORDS = new Set(
  'name date birth father mother spouse signature permanent account number income tax department government india card address gender male female dob of the and'.split(' '),
);
const NAME_LABEL = `(?:(?:[Ff]ull|[Ee]mployee|[Cc]andidate|[Aa]pplicant|[Cc]ustomer|[Aa]ccount [Hh]older(?:'s)?|[Ff]ather'?s|[Mm]other'?s|[Ss]pouse|[Gg]uardian'?s) )?(?:[Nn]ame|NAME|[Nn][ae](?:m|rn)e)|(?<![\\u0900-\\u097f])(?:पिता का नाम|नाम)(?![\\u0900-\\u097f])|[SDWC]/[Oo]|[Nn]ominee|NOMINEE|[Hh]usband'?s [Nn]ame|(?:[Ss]ole|SOLE|[Ff]irst|FIRST|[Ss]econd|SECOND|[Jj]oint|JOINT|[Aa]ccount|ACCOUNT) (?:[Hh]older|HOLDER)`;
// A word, or an initial like "A." — so a full stop ends the name instead of
// pulling in the next sentence.
// Letters with accents too: "Boström", "Tomé", "TOÑO".
const LETTER = "A-Za-zÀ-ÖØ-öø-ɏ";
const UPPER = 'A-ZÀ-ÖØ-Þ';
const NAME_WORD = `[${UPPER}](?:\\.|[${LETTER}'’-]*)`;
// In two-column forms the next label follows the name on the same line
// ("Employee name Asha Testuser Employee ID ..."), so a name stops before
// a word that is usually a label.
const LABEL_WORDS = 'employee id department designation date pan aadhaar email mobile phone dob code no number gender address account bank uan ifsc pay emp grade location joining branch customer client member policy folio ref reference nominee relation status statement period type'.split(' ');
const ci = (w: string) => w.replace(/[a-z]/g, (c) => `[${c.toUpperCase()}${c}]`);
/** Case-insensitive label from plain words: "medical record" also matches "MEDICAL RECORD", "Medical Record". */
const lab = (...phrases: string[]) => phrases.map((ph) => ph.split(' ').map(ci).join('[ \\t]?')).join('|');
/** The same, but the word must be followed by No, Number, ID or # ("Hospital No", "Visit ID"): on its own it is too common. */
const labNo = (...phrases: string[]) => `(?:${lab(...phrases)})[ \\t]?(?:[Nn]o\\.?|NO\\.?|[Nn]umber|NUMBER|#|ID|Id)`;
const NOT_A_LABEL = `(?!(?:${LABEL_WORDS.map(ci).join('|')})(?![A-Za-z]))`;
// A title before the name ("Mr. Rohan Mehta", "Smt Asha Devi") is skipped:
// it isn't private, and the name after it is what gets boxed.
const TITLE = `(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr|Shri|Smt|Sri|Kum|Prof|MR|MRS|MS|MISS|DR|SHRI|SMT|SRI|KUM|PROF)\\.?[ \\t]+)?`;
const NAME_VALUE = `${NAME_WORD}(?: ${NOT_A_LABEL}${NAME_WORD}){1,4}(?![${LETTER}0-9-])`;


/** Words that end a "name" captured after a label: it was a company, a role or a heading. */
function validName(m: string, single = false): ValidationLevel | null {
  const words = m.replace(/,/g, ' ').trim().split(/\s+/);
  if (!single && words.length < 2) return null;
  // Chat and letters: "Customer: Hi, I'm ...", "Agent: Hello Camille".
  if (words.some((w) => CHAT_WORDS.has(w.toLowerCase().replace(/[^a-z']/g, '')))) return null;
  if (words.some((w) => NOT_NAME_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, '')))) return null;
  if (words.every((w) => ROLE_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, '')))) return null;
  if (looksLikeCompany(m)) return null;
  return 'format-only';
}

const CHAT_WORDS = new Set("hi hello hey oh yes no ok okay thanks thank sure please i i'm im you we my our your this that it the a an good great welcome sorry goodbye bye dear".split(' '));

/** Job titles, departments and headings that follow a sign-off in place of a name. */
const ROLE_WORDS = new Set(
  'officer agent representative assistant associate executive specialist analyst advisor adviser consultant engineer accountant clerk coordinator supervisor lead group company bank inc ltd llc human resources hr team department dept office customer service services support care claims billing accounts finance legal management the manager director officer head admin administration sales marketing operations recruitment hiring talent acquisition payroll desk committee board secretary principal registrar desk warden doctor physician nurse staff management unit enclosed enclosure encl attachments attachment annexure cc sincerely regards yours faithfully thanks name'.split(' '),
);

/** The line under a sign-off is a name if it isn't a role or department, and has a name in it. */
function signedName(m: string): boolean {
  if (validName(m, true) === null) return false;
  const words = m.toLowerCase().replace(/[^\p{L}\s'-]/gu, '').split(/\s+/);
  // "Loan Officer", "Customer Service Team": a role signs, not a person.
  if (words.some((w) => ROLE_WORDS.has(w))) return false;
  // Two or more words in a signature's place are a name ("Mattia Fioravanti-Battelli").
  // One word must be a known first name ("Thanks,\nDaniel").
  if (words.length >= 2) return true;
  return words.some((w) => GLOBAL_GIVEN.has(w) || GLOBAL_SURNAMES.has(w) || INDIAN_GIVEN.has(w) || INDIAN_SURNAMES.has(w) || nameScore(w) >= 0.9);
}

const SEP = '[ -]?';
// "<thing> name": the name of a chemical, a bank, a brand, not of a person.
const THING_NAME_WORDS = lab(
  'chemical', 'product', 'brand', 'strategy', 'bank', 'company', 'firm', 'business', 'school', 'college', 'university', 'hospital', 'clinic', 'project', 'plan', 'scheme',
  'fund', 'drug', 'medicine', 'index', 'file', 'domain', 'event', 'program', 'programme', 'course', 'device', 'model', 'item', 'trade', 'street', 'village', 'city', 'town',
  'building', 'society', 'branch', 'organisation', 'organization', 'facility', 'test', 'lab', 'laboratory', 'service', 'vessel', 'ship', 'port', 'insurer', 'employer',
  'farm', 'shop', 'store', 'hotel', 'restaurant', 'app', 'application', 'software', 'network', 'host', 'server', 'database', 'table', 'column', 'field', 'variable',
  'policy', 'account type', 'scheme', 'security', 'asset', 'instrument', 'portfolio', 'trading firm', 'law firm', 'institution', 'agency', 'vendor', 'supplier', 'carrier',
);

// Labels for a person's name in forms, medical papers, contracts and letters ("Patient:", "Policyholder:", "By:").
const PERSON_LABELS = lab(
  'patient', 'member', 'insured', 'policyholder', 'policy holder', 'life assured', 'proposer', 'beneficiary', 'subscriber', 'guarantor', 'borrower', 'co-borrower',
  'applicant', 'tenant', 'landlord', 'lessee', 'lessor', 'owner', 'buyer', 'seller', 'witness', 'consultant', 'contractor', 'employee', 'payee',
  'attending', 'attending physician', 'attending doctor', 'physician', 'doctor', 'surgeon', 'consultant doctor', 'treating doctor', 'referring MD', 'referring physician', 'referring doctor', 'referred by', 'ordering provider', 'provider',
  'prepared by', 'signed by', 'approved by', 'reviewed by', 'verified by', 'authorised signatory', 'authorized signatory', 'contact person', 'emergency contact', 'next of kin',
  'legal name', 'attn', 'attention', 'insured person', 'claimant', 'deceased', 'spouse', 'father', 'mother', 'guardian', 'parent', 'student', 'author', 'recipient', 'sender',
  'consignee', 'shipper', 'signature', 'signed', 'user', 'agent', 'customer', 'client', 'account holder', 'cardholder', 'card holder', 'prescriber', 'prescribing doctor',
  'interviewer', 'interviewee', 'candidate', 'nominee', 'executor', 'trustee', 'settlor', 'donor', 'heir', 'partner', 'director', 'shareholder', 'proprietor', 'notary',
);
// "Gonzalez, Carlos" on forms that ask for the surname first.
const SURNAME_FIRST = `${NAME_WORD},[ \\t]+${NAME_WORD}(?: ${NAME_WORD})?(?![A-Za-z0-9-])`;
// Openings and closings around a name in letters and emails.
const SALUTATION_GENERIC = new Set('it sir madam sirs madams colleague colleagues customer customers team all member members patient policyholder valued hiring manager doctor friend friends parent parents applicant candidate client partner partners concerned whom everyone folks there hr support recruiter recruiters reader'.split(' '));
const CLOSING = '(?:[Bb]est(?: [Rr]egards| [Ww]ishes)?|[Kk]ind [Rr]egards|[Ww]arm [Rr]egards|[Rr]egards|[Ss]incerely|[Yy]ours (?:[Ss]incerely|[Ff]aithfully|[Tt]ruly)|[Tt]hanks(?: and [Rr]egards| & [Rr]egards)?|[Tt]hank [Yy]ou|[Cc]heers|[Rr]espectfully|[Ww]ith [Tt]hanks)';

/** Words printed on ID cards and forms that are not people's names. */
const CARD_WORDS = new Set(
  'INCOME TAX DEPARTMENT GOVT GOVERNMENT OF INDIA PERMANENT ACCOUNT NUMBER CARD REPUBLIC ELECTION COMMISSION UNIQUE IDENTIFICATION AUTHORITY MALE FEMALE DRIVING LICENCE LICENSE PASSPORT SIGNATURE DATE BIRTH NAME FATHER FATHERS MOTHER ADDRESS THE AND DOB YEAR VALID TILL ISSUE ISSUED BANK STATEMENT TOTAL BALANCE PAN QR CODE AADHAAR VID ENROLMENT HELP CONTACT SECURITIES LIMITED LTD PVT PRIVATE NSDL CDSL DEMAT ACCOUNTS INSURANCE NONE WITH NATIONAL MUTUAL FUND FOLIOS FOLIO DETAILS TYPE POLICY POLICIES SINGLE'.split(' '),
);

/** Edges: not glued to other letters or digits. */
const L = '(?<![A-Za-z0-9])';
const R = '(?![A-Za-z0-9])';

/**
 * Labelled values: "<label> [No./Number] [:] <value>", value on the same
 * line or the next. Only the value is boxed. Used for numbers that have no
 * fixed format of their own, like bank account or folio numbers.
 */
function labelled(labels: string, value: string): RegExp {
  return new RegExp(
    `(?<![A-Za-z])(?:${labels})(?![A-Za-z])\\.?[ \t]*(?:(?:is|was|of)[ \t]+)?(?:[Nn]o\\.?|NO\\.?|[Nn]umber|NUMBER|#|ID|Id|[Cc]ode|CODE)?[ \t]*(?:\\([A-Za-z /]{2,12}\\))?[ \t]*[:.#-]?[ \t]*\n?[ \t]*(${value})${R}`,
    'gd',
  );
}

const ACCOUNT_LABELS = [
  '[Aa](?:ccount|CCOUNT|/[Cc]|cct\\.?)',
  '[Ff]olio',
  'FOLIO',
  '[Pp]olicy',
  'POLICY',
  '[Cc]ustomer ?(?:ID|Id|[Nn]o)',
  'CUSTOMER ?ID',
  'CIF',
  'CRN',
  '[Ll]oan (?:[Aa]ccount|A/[Cc])',
  'UAN',
  'PRAN',
  'CKYC',
  'KIN',
  '[Mm]ember ?(?:ID|Id)',
  '[Ee]mp(?:loyee)?\\.? ?(?:ID|Id|[Cc]ode)',
  '[Rr]oll',
  '[Rr]egistration',
  '[Aa]pplication',
  '[Cc]onsumer',
  '[Cc]ertificate',
  '[Ss]ubscriber ?ID',
  // Insurance: member, group and claim numbers.
  '[Gg]roup ?(?:[Nn]o|NO|[Nn]umber|#|ID)',
  'GROUP ?(?:NO|NUMBER|#|ID)',
  '[Cc]laim',
  'CLAIM',
  '[Cc]ontract',
  '[Cc]ard ?(?:[Nn]o|[Nn]umber)',
  // Payslip and pension numbers. These need "No"/"A/c" after them, because a
  // bare "PF" on a payslip is followed by an amount, not a number.
  'E?PF (?:[Nn]o|NO|A/[Cc]|[Aa]ccount|[Nn]umber)',
  'ESIC? (?:[Nn]o|NO|[Nn]umber|IP ?[Nn]o)',
  'PPO',
  '[Rr]ation ?[Cc]ard',
  '[Ss]tudent ?(?:ID|Id)',
  '[Ee]nrol(?:l)?ment',
].join('|');
const ID_VALUE = '[A-Za-z0-9][A-Za-z0-9/-]{2,24}[A-Za-z0-9]';
// A number written in groups: "0012 3456 7890", "4410-0293-84".
const GROUPED_DIGITS = '\\d{2,6}(?:[ -]\\d{2,6}){1,4}';
const ANY_ID = `${GROUPED_DIGITS}|${ID_VALUE}`;


// Medical record and patient numbers.
const MEDICAL_LABELS = [
  'MRN',
  'M\\.R\\.N\\.?',
  'UHID',
  'MR ?No',
  lab('medical record', 'med rec', 'med record', 'medical rec', 'NHS', 'CHI', 'medicare', 'medicaid', 'medicare beneficiary', 'MBI', 'health insurance claim', 'accession'),
  labNo('hospital', 'hosp', 'patient', 'pt', 'chart', 'admission', 'encounter', 'visit', 'specimen', 'sample', 'lab', 'case', 'health', 'IP', 'IPD', 'OP', 'OPD', 'inpatient', 'outpatient', 'ABHA', 'bed head ticket'),
].join('|');

// National and tax ID numbers that have no fixed shape of their own here.
const NATIONAL_ID_LABELS = `${lab('national id', 'national identity', 'govt id', 'government id', 'tax id', 'tax identification', 'taxpayer id', 'TIN', 'ITIN', 'EIN', 'FEIN', 'employer identification', 'NRIC', 'CNIC', 'NIN', 'emirates id', 'iqama', 'alien registration', 'A-number', 'USCIS')}|${labNo('identity card', 'id card', 'identification', 'ID', 'visa', 'permit', 'green card', 'resident id', 'residence permit')}`;
const SSN_LABELS = `${lab('SSN', 'SSN/TIN', 'SSN / TIN', 'social security', 'soc sec', 'SS')}`;
const SIN_LABELS = lab('SIN', 'social insurance');
const DL_LABELS = `${lab("driver's licence", "driver's license", 'drivers licence', 'drivers license', 'driver licence', 'driver license', 'driving licence', 'driving license', 'DL', 'D/L', 'licence', 'license')}`;
const PHONE_LABELS = lab('phone', 'telephone', 'tel', 'mobile', 'mob', 'cell', 'cellphone', 'fax', 'landline', 'contact', 'contact no', 'ph', 'whatsapp', 'direct', 'office', 'home phone', 'work phone');
const COMPANY_LABELS = lab('company', 'company name', 'business name', 'employer', 'employer name', 'insurer', 'insurance company', 'insurance carrier', 'carrier', 'primary insurance', 'secondary insurance', 'insurance', 'TPA', 'TPA / insurer', 'bank', 'bank name', 'organisation', 'organization', 'firm', 'payer', 'vendor', 'lender', 'hospital name', 'clinic name', 'school', 'university', 'college', 'name of employer', 'name of bank', 'name of company');

const DP_LABELS = 'DP ?ID|D\\.P\\. ?ID|[Dd]epository [Pp]articipant ?ID';
const CLIENT_LABELS = '[Cc]lient ?(?:ID|Id|[Cc]ode)|CLIENT ?ID|BO ?ID|[Bb]eneficiary (?:[Oo]wner )?ID|[Dd]emat (?:[Aa]ccount|A/[Cc])';

const VEHICLE_STATES =
  'AN|AP|AR|AS|BR|CG|CH|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TN|TR|TS|UK|UP|WB';
const PIN_LABELS = 'PIN ?[Cc]ode|PIN|Pincode|PINCODE|[Pp]in ?[Cc]ode|[Pp]ostal [Cc]ode';
const ADDRESS_LABEL = '(?:(?:[Rr]esidential|[Pp]ermanent|[Cc]orrespondence|[Cc]urrent|[Mm]ailing|[Bb]illing|[Ss]hipping|[Hh]ome) )?(?:[Aa]ddress|ADDRESS)|पता';

export const RULES: Rule[] = [
  {
    // CDSL demat account (BO ID): 16 digits, DP part starts 12 or 13. Card
    // numbers never start with 12/13 at 16 digits, so this goes first.
    category: 'demat',
    pattern: new RegExp(`(?<![\\d-])1[23]\\d{6}${SEP}\\d{8}(?![\\d-])`, 'g'),
    validate: () => 'format-only',
    priority: 0.5,
  },
  {
    // NSDL demat account: "IN" + 6-digit DP ID + 8-digit client ID.
    category: 'demat',
    pattern: new RegExp(`${L}IN ?\\d{6}${SEP}\\d{8}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 0.5,
  },
  {
    category: 'credit_card',
    // 13 to 19 digits, optionally grouped with spaces or hyphens.
    pattern: new RegExp(`(?<![\\d-])\\d(?:${SEP}\\d){12,18}(?![\\d-])`, 'g'),
    validate: (m) => (luhnValid(m) && !/^(\d)\1+$/.test(m.replace(/\D/g, '')) ? 'format-and-checksum' : null),
    priority: 1,
  },
  {
    category: 'aadhaar',
    pattern: new RegExp(`(?<![\\d-])[2-9]\\d{3}${SEP}\\d{4}${SEP}\\d{4}(?![\\d-])`, 'g'),
    validate: (m) => (aadhaarValid(m) ? 'format-and-checksum' : null),
    priority: 2,
  },
  {
    // Contains a PAN inside it, so it must win over the PAN rule.
    category: 'gstin',
    pattern: new RegExp(`${L}\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]${R}`, 'g'),
    validate: (m) => (gstinValid(m) ? 'format-and-checksum' : null),
    priority: 2.5,
  },
  {
    category: 'pan',
    pattern: new RegExp(`(?<![A-Za-z0-9])[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z] ?\\d{4} ?[A-Z](?![A-Za-z0-9])`, 'g'),
    validate: () => 'format-only',
    priority: 3,
  },
  {
    category: 'email',
    // Allows a line break right after "@" or a dot, because long emails wrap.
    pattern: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@\n?(?:[A-Za-z0-9-]+\.\n?)+[A-Za-z]{2,}(?![A-Za-z0-9-])/g,
    validate: () => 'format-only',
    priority: 4,
  },
  {
    category: 'phone_in',
    // Optional +91 / 0091 / 0 prefix, then a 10-digit mobile starting 6-9,
    // with any single spaces or hyphens between digits: 9876543210,
    // 98765 43210, 98765-43210, 987 654 3210.
    pattern: /(?<![\d+])(?<!\+\d{1,3}[ -])(?:(?:\+|00)?91[ -]?|0)?[6-9](?:[ -]?\d){9}(?![\d-])/g,
    validate: (m) => {
      const d = m.replace(/\D/g, '').replace(/^(0091|91|0)(?=[6-9]\d{9}$)/, '');
      return d.length === 10 && !/^(\d)\1{9}$/.test(d) ? 'format-only' : null;
    },
    priority: 5,
  },
  {
    category: 'ssn_us',
    // Requires the AAA-GG-SSSS hyphen form; excludes ranges never issued.
    pattern: /(?<![\d-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 6,
  },
  {
    category: 'dob',
    // Only dates next to a birth-date label (same line or the next line).
    // Dates on their own are everywhere in documents and mostly harmless.
    // One blank line between label and date is allowed: the image reader often puts one there.
    pattern: new RegExp(`(?<![A-Za-z])${DOB_LABEL}[^\\d\\n]{0,40}(?:\\n[ \\t]*){0,2}[^\\d\\n]{0,20}?(${DATE})(?!\\d)`, 'gd'),
    group: 1,
    validate: (m) => (plausibleDate(m) ? 'format-only' : null),
    priority: 7,
  },
  {
    category: 'name',
    // A capitalised name right after a "Name" label, e.g. "Employee name: Asha
    // Testuser" or a bilingual card label "नाम / Name" with the name below it.
    // A short junk line between label and value (OCR reads card borders as "|") is allowed.
    // Not the name of a thing ("Chemical name:", "Bank Name:", "Brand Name |"),
    // not a template's "[Your Name]", not markup (name="Inflation Swap").
    pattern: new RegExp(`(?<![A-Za-z])(?<!(?:${THING_NAME_WORDS})[ \\t]?)(?:${NAME_LABEL})(?![A-Za-z])(?![ \\t]*[\\]=])(?![^\\n]{0,20}\\])[^\\n:]{0,20}?:?[ \\t]*(?:\\n[^A-Za-z\\n]{0,4})?\\n?[ \\t]*${TITLE}(${NAME_VALUE})`, 'gd'),
    group: 1,
    validate: (m) => {
      const words = m.toLowerCase().split(/\s+/);
      if (words.some((w) => NOT_NAME_WORDS.has(w.replace(/[^a-z]/g, '')))) return null;
      // "Business name: Initech LLC" is a company; the company rules report it.
      if (looksLikeCompany(m)) return null;
      return 'format-only';
    },
    priority: 8,
  },
  {
    category: 'aadhaar',
    // Aadhaar Virtual ID: 16 digits, often in groups of four, next to its label.
    // Above the card rule: a VID can pass the card checksum by chance.
    pattern: labelled('VID|Virtual ID|VIRTUAL ID', '\\d{4} ?\\d{4} ?\\d{4} ?\\d{4}'),
    group: 1,
    validate: () => 'format-only',
    priority: 0.85,
    evidence: 'Aadhaar Virtual ID',
  },
  {
    category: 'address',
    // An address with no label, found by its PIN code: a real one (India
    // Post's list) with its own town, district or state next to it. Lines
    // above are taken in while they read like an address (see addresses.ts).
    // Ahead of names, so "Lakshmi Nagar" inside an address stays part of it.
    pattern: /(?!)/g,
    find: (text) => findAddresses(text).filter((h) => h.place),
    validate: () => 'format-only',
    priority: 8.1,
    evidence: 'PIN code matches the town',
  },
  {
    category: 'address',
    // The same, where the town isn't written but address words are ("Flat",
    // "Road", "Nagar").
    pattern: /(?!)/g,
    find: (text) => findAddresses(text).filter((h) => !h.place),
    validate: () => 'format-only',
    priority: 8.1,
    evidence: 'Real PIN code in an address',
  },
  {
    category: 'name',
    // A name anywhere, no label needed, if it's made of common Indian first
    // names and surnames (bundled list; see indianNames.ts).
    pattern: /(?!)/g,
    find: (text) => findIndianNames(text).filter((h) => !h.byModel),
    validate: () => 'format-only',
    priority: 8.2,
    evidence: 'Common Indian name',
  },
  {
    category: 'name',
    // The same, where a word isn't on the list but the tiny on-device name
    // model says it looks like an Indian name (see nameModel.ts).
    pattern: /(?!)/g,
    find: (text) => findIndianNames(text).filter((h) => h.byModel),
    validate: () => 'format-only',
    priority: 8.3,
    evidence: 'Looks like an Indian name',
  },
  {
    category: 'passport',
    // Indian passport: a letter (not Q, X or Z), then 7 digits, first and last not 0.
    pattern: new RegExp(`${L}[A-PR-WY][1-9]\\d ?\\d{4}[1-9]${R}`, 'g'),
    validate: () => 'format-only',
    priority: 9,
  },
  {
    category: 'voter_id',
    // EPIC number: 3 letters + 7 digits.
    pattern: new RegExp(`${L}[A-Z]{3}\\d{7}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 9,
  },
  {
    category: 'driving_licence',
    // State code, RTO code, year of issue (19xx/20xx), 7-digit serial.
    pattern: new RegExp(`${L}[A-Z]{2}[ -]?\\d{2}[ -]?(?:19|20)\\d{2}[ -]?\\d{7}${R}`, 'g'),
    validate: () => 'format-only',
    // Above cards: its 13 digits can pass the card checksum by chance, and a
    // card match would leave the state letters ("MH") showing.
    priority: 0.95,
  },
  {
    category: 'vehicle',
    pattern: new RegExp(`${L}(?:(?:${VEHICLE_STATES})[ -]?\\d{1,2}[ -]?[A-Z]{1,3}[ -]?\\d{4}|\\d{2} ?BH ?\\d{4} ?[A-Z]{1,2})${R}`, 'g'),
    validate: () => 'format-only',
    priority: 10,
  },
  {
    category: 'abha',
    // Ayushman Bharat Health Account: 14 digits as 2-4-4-4.
    pattern: /(?<![\d-])\d{2}-\d{4}-\d{4}-\d{4}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 10,
  },
  {
    category: 'iban',
    pattern: new RegExp(`${L}[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?${R}`, 'g'),
    validate: (m) => (ibanValid(m) ? 'format-and-checksum' : null),
    priority: 2.6,
  },
  {
    category: 'upi',
    // handle@bank, with no dot after the @ (that would be an email).
    pattern: /(?<![\w.@-])[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}(?![\w.@-])/g,
    validate: () => 'format-only',
    priority: 4.5,
  },
  {
    category: 'ifsc',
    // Bank branch code: 4 letters, a zero, then 6 letters or digits. Not secret
    // by itself, but next to an account number it names the exact branch.
    pattern: new RegExp(`${L}[A-Z]{4}0[A-Z0-9]{6}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 4.6,
  },
  {
    category: 'demat',
    pattern: labelled(DP_LABELS, 'IN ?\\d{6}|\\d{8}'),
    group: 1,
    validate: () => 'format-only',
    priority: 0.8,
  },
  {
    category: 'demat',
    pattern: labelled(CLIENT_LABELS, ID_VALUE),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    // A label is stronger evidence than a shape, so labelled numbers win over
    // shape-only rules like cards (a bank account can pass the card checksum).
    priority: 0.8,
  },
  {
    category: 'account_id',
    pattern: labelled(ACCOUNT_LABELS, ID_VALUE),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    priority: 0.9,
  },
  {
    category: 'address',
    // Rest of the line after an "Address" label; if the label ends its line, the next line.
    // Stops at a column break (a tab, see normalize.ts), so it never takes in
    // the next column's label and value.
    pattern: new RegExp(`(?<![A-Za-z])(?:${ADDRESS_LABEL})(?![A-Za-z])[ \\t]*[:.-]?[ \\t]*\\n?[ \\t]*([^\\n\\t]{8,160})`, 'gd'),
    group: 1,
    // A real address has letters and a number or a comma.
    validate: (m) => (/[A-Za-z]{3}/.test(m) && /\d|,/.test(m) ? 'format-only' : null),
    priority: 13,
  },
  {
    category: 'address',
    // In running text: "residing at 12, Lake View, Pune 411045". Ends at the PIN code,
    // so the rest of the sentence stays readable.
    pattern: /(?<![A-Za-z])(?:[Rr]esiding at|[Rr]esident of|[Ll]iving at|R\/[Oo]:?)[ \t]+([^\n\t]{4,120}?(?<!\d)[1-9]\d{2} ?\d{3}(?!\d))/dg,
    group: 1,
    validate: (m) => (/[A-Za-z]{3}/.test(m) ? 'format-only' : null),
    priority: 13,
  },
  {
    category: 'address',
    // Indian PIN code next to its label.
    pattern: labelled(PIN_LABELS, '[1-9]\\d{2} ?\\d{3}'),
    group: 1,
    validate: (m) => (isRealPin(m) ? 'format-only' : null),
    priority: 13,
    evidence: 'Real PIN code',
  },
  {
    category: 'address',
    // A PIN code India Post doesn't list, next to its label: still flagged
    // (new codes, or OCR misreading a digit), on the label alone.
    pattern: labelled(PIN_LABELS, '[1-9]\\d{2} ?\\d{3}'),
    group: 1,
    validate: () => 'format-only',
    priority: 13.1,
  },
  // ------------------------------------------------------------------
  // Beyond India: the kinds of detail other "smart redact" tools look for
  // (names, companies, SSNs and other IDs, birth dates, addresses, phones,
  // account and policy numbers, medical record numbers), in US, UK and
  // international documents.
  {
    category: 'company',
    // Names ending in Ltd, Inc, LLC, GmbH... or in an organisation word
    // (Bank, Hospital, Insurance) after a distinctive name (companies.ts).
    // Ahead of the name rules, so "Kiran Kumar Motors" is a company, not a person.
    pattern: /(?!)/g,
    find: (text) => findCompanies(text).filter((h) => h.legal),
    validate: () => 'format-only',
    priority: 8.12,
    evidence: 'Ends in Ltd, Inc or similar',
  },
  {
    category: 'company',
    pattern: /(?!)/g,
    find: (text) => findCompanies(text).filter((h) => !h.legal),
    validate: () => 'format-only',
    priority: 8.13,
    evidence: 'Organisation name',
  },
  {
    category: 'company',
    // "Employer: Globex", "Insurer: Star Health", "Bank name: Tidewater FCU".
    pattern: new RegExp(`(?<![A-Za-z])(?:${COMPANY_LABELS})(?![A-Za-z])[ \\t]*(?:\\([^)\\n]{1,20}\\))?[ \\t]*:[ \\t]*([A-Z0-9][A-Za-z0-9&.,'’ -]{1,70}?)(?=[ \\t]*(?:\\t|\\n|$|\\(|;| {2}))`, 'gd'),
    group: 1,
    // A name, not an amount ("Insurance: USD 3,000"), a number or an email.
    validate: (m) => (/[A-Za-z]{2}/.test(m) && m.split(/\s+/).length <= 9 && !/@|\d.*\d|[$£€₹]|\b(?:USD|INR|EUR|GBP|Rs|N\/?A|None|Nil|Self)\b/i.test(m) ? 'format-only' : null),
    priority: 8.11,
    evidence: 'Next to a company label',
  },
  {
    category: 'name',
    // A name after a role label: "Patient: Emily Carter", "Policyholder: Rohan Mehta",
    // "Attending physician: Dr. Laura Mitchell", "Last name, First name: Gonzalez, Carlos".
    pattern: new RegExp(`(?<![A-Za-z])(?:${PERSON_LABELS})(?![A-Za-z])(?:[ \\t]+(?:[Nn]ame|NAME))?[ \\t]*(?:\\([^)\\n]{1,20}\\))?[ \\t]*[:-][ \\t]*${TITLE}(${SURNAME_FIRST}|${NAME_WORD}(?: ${NAME_WORD}){1,4}(?![A-Za-z0-9-]))`, 'gd'),
    group: 1,
    validate: (m) => validName(m),
    // Just after the "Name:" rule, which keeps the names it already finds.
    priority: 8.01,
    evidence: 'Next to a role label',
  },
  {
    category: 'name',
    // "Last name, First name: Gonzalez, Carlos" and "Name (Last, First): ..."
    pattern: new RegExp(`(?<![A-Za-z])(?:[Ll]ast [Nn]ame|LAST NAME|[Ss]urname|SURNAME)[^\\n:]{0,30}:[ \\t]*(${SURNAME_FIRST})`, 'gd'),
    group: 1,
    validate: (m) => validName(m),
    priority: 7.8,
  },
  {
    category: 'name',
    // A title before a name, anywhere: "Mr. Rohan Mehta", "Dr Laura Mitchell", "Dr. Carter".
    // "Dr" after a capitalised word is a street ("Lakeview Dr."), so it is skipped there.
    pattern: new RegExp(`(?:(?<![A-Za-z])(?:Mr|Mrs|Ms|Mx|Miss|Prof|Shri|Smt|Kum|MR|MRS|MS|PROF|SHRI|SMT)|(?<![A-Z][A-Za-z]*[ \\t])(?<![A-Za-z])(?:Dr|DR))\\.?[ \\t]+(${NAME_WORD}(?: ${NAME_WORD}){0,3})(?![A-Za-z0-9-])`, 'gd'),
    group: 1,
    validate: (m) => validName(m, true),
    priority: 8.05,
    evidence: 'After Mr, Ms, Dr...',
  },
  {
    category: 'name',
    // "Dear Priya," / "Dear Mr. Whitaker:" / "Hi Daniel,"
    pattern: new RegExp(`(?<![A-Za-z])(?:Dear|DEAR|Hi|Hello|Hey)[ \\t]+${TITLE}(${NAME_WORD}(?: ${NAME_WORD}){0,3})[ \\t]*(?=[,:!\\n])`, 'gd'),
    group: 1,
    validate: (m) => (m.toLowerCase().split(/\s+/).every((w) => SALUTATION_GENERIC.has(w.replace(/[^a-z]/g, ''))) ? null : validName(m, true)),
    priority: 8.06,
    evidence: 'After "Dear"',
  },
  {
    category: 'name',
    // The name under a sign-off: "Kind regards,\nKevin Whitaker" / "Thanks,\nDaniel".
    pattern: new RegExp(`(?<![A-Za-z])${CLOSING}[ \\t]*[,.!]?[ \\t]*\\n(?:[ \\t]*\\n)?[ \\t]*${TITLE}(${NAME_WORD}(?: ${NAME_WORD}){0,3})[ \\t]*(?=\\n|$)`, 'gd'),
    group: 1,
    validate: (m) => (signedName(m) ? 'format-only' : null),
    priority: 8.07,
    evidence: 'Signed at the end',
  },
  {
    category: 'name',
    // Sworn statements and applications: "I, John Doe, hereby certify..."
    pattern: new RegExp(`(?<=^|\\n|[.:][ \\t])[ \\t]*I,[ \\t]+${TITLE}(${NAME_WORD}(?: ${NAME_WORD}){1,3}),`, 'gd'),
    group: 1,
    validate: (m) => validName(m),
    priority: 8.04,
    evidence: 'Signs as "I, ..."',
  },
  {
    category: 'name',
    // Contract parties: "between Bianca Sanguineti, a resident of ...", "and John Doe, an individual".
    pattern: new RegExp(`(?<![A-Za-z])(?:between|and|by|to)[ \\t]+${TITLE}(${NAME_WORD}(?: ${NAME_WORD}){1,3}),?[ \\t]+(?:an?|the)[ \\t]+(?:individual|resident|person|adult|minor|citizen|natural person|married|single|national|employee|tenant|borrower|guarantor)(?![A-Za-z])`, 'gd'),
    group: 1,
    validate: (m) => validName(m),
    priority: 8.045,
    evidence: 'A party to an agreement',
  },
  {
    category: 'name',
    // Email headers: "From: Emily Carter <emily@...>", "To: ...", "Cc: ...".
    pattern: /(?<=^|\n)[ \t]*(?:From|To|Cc|CC|Bcc|Sender|Reply-To)[ \t]*:[ \t]*((?:[A-Z][A-Za-z'’.-]*)(?: [A-Z][A-Za-z'’.-]*){1,3})(?=[ \t]*(?:<|\(|\n|,|;|$))/dg,
    group: 1,
    validate: (m) => validName(m),
    priority: 8.08,
    evidence: 'Email sender or recipient',
  },
  {
    category: 'name',
    // A name anywhere, written first name first, made of common first names
    // and surnames from the US census list (globalNames.ts).
    pattern: /(?!)/g,
    find: (text) => findGlobalNames(text),
    validate: () => 'format-only',
    priority: 8.25,
    evidence: 'Common first name and surname',
  },
  {
    category: 'name',
    // A clear first name with a surname no list has: "Imran Dhobi".
    pattern: /(?!)/g,
    find: (text) => findLikelyNames(text),
    validate: (m) => (looksLikeCompany(m) ? null : 'format-only'),
    priority: 8.35,
    evidence: 'Looks like a name',
  },
  // Spanish, French, German, Italian and Portuguese labels (europeanLabels.ts).
  {
    category: 'name',
    pattern: EUROPEAN_NAME,
    group: 1,
    validate: (m) => (looksLikeCompany(m) ? null : 'format-only'),
    priority: 8.015,
  },
  {
    category: 'address',
    pattern: EUROPEAN_ADDRESS,
    group: 1,
    validate: (m) => (/\d/.test(m) ? 'format-only' : null),
    priority: 7.95,
  },
  {
    category: 'passport',
    pattern: EUROPEAN_PASSPORT,
    group: 1,
    validate: (m) => (hasDigits(m, 4) ? 'format-only' : null),
    priority: 0.86,
  },
  {
    category: 'national_id',
    pattern: EUROPEAN_ID,
    group: 1,
    validate: (m) => (hasDigits(m, 5) ? 'format-only' : null),
    priority: 0.87,
  },
  {
    category: 'dob',
    pattern: EUROPEAN_BIRTH_DATE,
    find: (text) =>
      [...text.matchAll(EUROPEAN_BIRTH_DATE)].map((m) => {
        const [start, end] = (m.indices![1] ?? m.indices![2])!;
        return { start, end };
      }),
    validate: () => 'format-only',
    priority: 7,
  },
  {
    category: 'address',
    // A US or UK address with no label, found by its state and ZIP code or
    // its postcode (intlAddresses.ts).
    pattern: /(?!)/g,
    find: (text) => findIntlAddresses(text),
    validate: () => 'format-only',
    priority: 8.09,
    evidence: 'ZIP code or postcode',
  },
  {
    category: 'address',
    // A house number and street with no ZIP code: "1428 Elm Street, Apt 4B".
    pattern: /(?!)/g,
    find: (text) => findStreetAddresses(text),
    validate: () => 'format-only',
    // After the PIN code and ZIP code rules, whose matches run further ("..., Pune 411001").
    priority: 8.105,
    evidence: 'House number and street',
  },
  {
    category: 'ssn_us',
    // "SSN: 123 45 6789", "Social Security Number 123456789", "SSN/TIN: 912-78-1234".
    pattern: labelled(SSN_LABELS, '\\d{3}[ -]?\\d{2}[ -]?\\d{4}'),
    group: 1,
    validate: (m) => (/^(?:000|666)/.test(m.replace(/\D/g, '')) ? null : 'format-only'),
    priority: 0.7,
  },
  {
    category: 'national_id',
    // US ITIN: like an SSN, but starts with 9 and has 50-65, 70-88, 90-92 or 94-99 in the middle.
    pattern: /(?<![\d-])9\d{2}-(?:5\d|6[0-5]|7\d|8[0-8]|9[0-2]|9[4-9])-\d{4}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 5.9,
    evidence: 'US ITIN format',
  },
  {
    category: 'national_id',
    // US EIN (employer tax ID): 2-7 digits with a hyphen, first two from the IRS's list.
    pattern: /(?<![\d-])(?:0[1-6]|1[0-6]|2[0-7]|3[0-9]|4[0-8]|5[0-9]|6[0-8]|7[1-7]|8[0-8]|9[0-58-9])-\d{7}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 6.1,
    evidence: 'US EIN format',
  },
  {
    category: 'national_id',
    // UK National Insurance number: QQ 12 34 56 C.
    pattern: /(?<![A-Za-z0-9])(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D](?![A-Za-z0-9])/g,
    validate: () => 'format-only',
    priority: 6.2,
    evidence: 'UK National Insurance format',
  },
  {
    category: 'national_id',
    // Canadian Social Insurance Number, next to its label, with its check digit.
    pattern: labelled(SIN_LABELS, '\\d{3}[ -]?\\d{3}[ -]?\\d{3}'),
    group: 1,
    validate: (m) => (sinValid(m) ? 'format-and-checksum' : null),
    priority: 0.71,
    evidence: 'Canadian SIN',
  },
  {
    category: 'national_id',
    // Other national and tax IDs, next to their label.
    pattern: labelled(NATIONAL_ID_LABELS, ANY_ID),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    priority: 0.92,
  },
  {
    category: 'driving_licence',
    // Any country's licence number, next to its label ("Driver's License No: D123-4567-8901").
    pattern: labelled(DL_LABELS, `${ANY_ID}|[A-Z0-9]{1,4}[ -]\\d{3,8}(?:[ -]\\d{2,8}){0,3}`),
    group: 1,
    validate: (m) => (hasDigits(m, 5) ? 'format-only' : null),
    priority: 0.93,
  },
  {
    category: 'passport',
    // Any country's passport number, next to its label.
    pattern: labelled(lab('passport'), '[A-Z0-9]{6,9}'),
    group: 1,
    validate: (m) => (hasDigits(m, 5) ? 'format-only' : null),
    priority: 0.94,
  },
  {
    category: 'medical_id',
    // Medical record, patient, hospital, NHS and Medicare numbers, next to their label.
    // Ahead of account numbers, so "Patient ID" isn't reported as an account.
    pattern: labelled(MEDICAL_LABELS, ANY_ID),
    group: 1,
    validate: (m) => (hasDigits(m, 3) && !isSpecificId(m) ? 'format-only' : null),
    priority: 0.88,
  },
  {
    category: 'medical_id',
    // NHS number written 3-3-4 with spaces, with its mod 11 check digit.
    pattern: /(?<![\d-])\d{3} \d{3} \d{4}(?![\d-])/g,
    validate: (m) => (nhsValid(m) ? 'format-and-checksum' : null),
    priority: 5.5,
    evidence: 'NHS number',
  },
  {
    category: 'medical_id',
    // US Medicare Beneficiary Identifier: 11 characters in a fixed letter/digit pattern.
    pattern: /(?<![A-Za-z0-9])[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y]{2}\d{2}(?![A-Za-z0-9])/g,
    validate: () => 'format-only',
    priority: 2.7,
    evidence: 'Medicare MBI format',
  },
  {
    category: 'account_id',
    // US bank routing number next to its label, with its check digit.
    pattern: labelled(lab('routing', 'ABA', 'ABA routing', 'routing transit', 'RTN', 'transit'), '\\d{9}'),
    group: 1,
    validate: (m) => (abaValid(m) ? 'format-and-checksum' : null),
    priority: 0.86,
    evidence: 'Bank routing number',
  },
  {
    category: 'account_id',
    // UK sort code next to its label.
    pattern: labelled(lab('sort code', 'sort'), '\\d{2}[- ]?\\d{2}[- ]?\\d{2}'),
    group: 1,
    validate: () => 'format-only',
    priority: 0.87,
    evidence: 'Bank sort code',
  },
  {
    category: 'account_id',
    // Account, policy and member numbers written in groups ("Account Number: 0012 3456 7890").
    pattern: labelled(ACCOUNT_LABELS, GROUPED_DIGITS),
    group: 1,
    validate: (m) => (hasDigits(m, 6) && !isSpecificId(m) ? 'format-only' : null),
    priority: 0.89,
  },
  {
    category: 'phone',
    // US and Canadian numbers: (217) 555-0143, 217-555-0143, 217.555.0143, +1 217 555 0143, 1-800-555-0199.
    pattern: /(?<![\d+-])(?:(?:\+1|1)[ .-]?)?(?:\([2-9]\d{2}\)[ .-]?|[2-9]\d{2}[.-]|(?<=\+1 |\+1-|1-)[2-9]\d{2}[ -])[2-9]\d{2}[ .-]\d{4}(?![\d-])/g,
    validate: (m) => (/^(\d)\1+$/.test(m.replace(/\D/g, '').slice(-10)) ? null : 'format-only'),
    // Ahead of Indian mobiles: "1-860-278-9389" also reads as a mobile from its 8.
    priority: 4.9,
  },
  {
    category: 'phone',
    // International numbers with a country code: +44 20 7946 0958, +971 50 123 4567, +1 (585) 494-9341.
    pattern: /(?<![\w+])\+(?!91[ -]?[6-9]\d{4}[ -]?\d{5}(?!\d))[1-9]\d{0,2}[ .-]?(?:\(\d{1,4}\)[ .-]?)?\d{1,5}(?:[ .-]?\d{2,5}){1,4}(?![\d-])/g,
    validate: (m) => {
      const n = m.replace(/\D/g, '').length;
      return n >= 8 && n <= 15 ? 'format-only' : null;
    },
    // Ahead of Indian mobiles: "+44 7923 212039" ends in what looks like one.
    priority: 4.95,
  },
  {
    category: 'phone',
    // National numbers with a trunk 0: UK 020 7946 0958 / 07700 900123, Indian
    // landlines 020-25678901 / (022) 2345 6789 / 080 4123 4567.
    pattern: /(?<![\d+-])(?:\(0\d{2,4}\)|0\d{2,4})[ -]?\d{3,4}[ -]?\d{3,4}(?![\d-])/g,
    validate: (m) => {
      const n = m.replace(/\D/g, '').length;
      return (n === 10 || n === 11) && /[ ()-]/.test(m) ? 'format-only' : null;
    },
    priority: 5.3,
  },
  {
    category: 'phone',
    // Any number after a phone label ("Tel:", "Fax", "Contact No."), whatever its format.
    pattern: new RegExp(`(?<![A-Za-z])(?:${PHONE_LABELS})(?![A-Za-z])\\.?[ \\t]*(?:[Nn]o\\.?|[Nn]umber|#)?[ \\t]*[:.-]?[ \\t]*(\\+?\\(?\\d[\\d ().-]{5,18}\\d)(?![\\d-])`, 'gd'),
    group: 1,
    validate: (m) => {
      const n = m.replace(/\D/g, '').length;
      return n >= 7 && n <= 15 && !/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(m) ? 'format-only' : null;
    },
    priority: 5.4,
  },
  {
    category: 'email',
    // Written out to dodge spam filters: "jane [at] example [dot] com".
    pattern: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+ ?(?:\[at\]|\(at\)| at ) ?[A-Za-z0-9-]+(?: ?(?:\[dot\]|\(dot\)| dot ) ?[A-Za-z0-9-]+)+(?![A-Za-z0-9])/g,
    validate: (m) => (/\[at\]|\(at\)/.test(m) || / at [a-z0-9-]+ dot /i.test(m) ? 'format-only' : null),
    priority: 4.2,
  },
  {
    category: 'masked_id',
    // Partly hidden IDs like HBXXXXXX6H or ****1234 still identify people when combined.
    pattern: /(?<![A-Za-z0-9*•])(?=[A-Za-z0-9*•]*[0-9])(?=[A-Za-z0-9*•]*(?:[Xx]{4}|[*•]{4}))[A-Za-z0-9]{0,8}(?:[Xx*•]{4,})[A-Za-z0-9]{0,8}(?![A-Za-z0-9*•])/g,
    validate: (m) => (m.length >= 6 && m.length <= 24 ? 'format-only' : null),
    priority: 14,
  },
  {
    category: 'long_number',
    // Any other run of 9 or more digits: account numbers without a label,
    // reference numbers. Last priority, so every named rule wins first.
    pattern: /(?<![\d.,/-])\d{9,18}(?![\d.,/-])/g,
    validate: (m) => (/^(\d)\1+$/.test(m) ? null : 'format-only'),
    priority: 20,
  },
  {
    category: 'email',
    // OCR only: the image reader often puts a space before or after the "@".
    pattern: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+ ?@ ?(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?![A-Za-z0-9-])/g,
    validate: (m) => (/ ?@ ?/.test(m) && / /.test(m) ? 'format-only' : null),
    priority: 4.1,
    ocrOnly: true,
  },
  {
    category: 'ifsc',
    // OCR only: the zero in a branch code is often read as the letter O.
    pattern: /(?<![A-Za-z0-9])[A-Z]{4}O[A-Z0-9]{6}(?![A-Za-z0-9])/g,
    validate: (m) => (/\d/.test(m.slice(5)) ? 'format-only' : null),
    priority: 20.1,
    ocrOnly: true,
  },
  {
    category: 'pan',
    // OCR only: a 10-character token that is a PAN once look-alikes are fixed.
    pattern: /(?<![A-Za-z0-9|])[A-Za-z0-9|]{5} ?[A-Za-z0-9|]{4} ?[A-Za-z0-9|](?![A-Za-z0-9|])/g,
    validate: (m) => (ocrPan(m) && !/^[A-Z]{3}[A-Z]{2}\d{4}[A-Z]$/.test(m.replace(/\s/g, '')) ? 'format-only' : null),
    priority: 3.1,
    ocrOnly: true,
  },
  {
    category: 'aadhaar',
    // OCR only: 12 digits in 4-4-4 groups, with look-alike letters read as digits.
    pattern: /(?<![A-Za-z0-9|])[0-9OoDQIl|ZSBG]{4}[ -]?[0-9OoDQIl|ZSBG]{4}[ -]?[0-9OoDQIl|ZSBG]{4}(?![A-Za-z0-9|])/g,
    validate: (m) => (ocrAadhaar(m) ? 'format-and-checksum' : null),
    priority: 2.1,
    ocrOnly: true,
  },
  // ------------------------------------------------------------------
  // Hindi (hindiNames.ts, hindiDetails.ts)
  {
    category: 'name',
    // "नाम: सुनीता शर्मा", "पिता का नाम" with the name beside or below it.
    pattern: /(?!)/g,
    find: (text) => findHindiNames(text).filter((h) => h.how === 'label'),
    validate: () => 'format-only',
    priority: 8.02,
    evidence: 'Next to a Hindi name label',
  },
  {
    category: 'name',
    // "श्री रमेश यादव", "डॉ. कमला मिश्रा"
    pattern: /(?!)/g,
    find: (text) => findHindiNames(text).filter((h) => h.how === 'title'),
    validate: () => 'format-only',
    priority: 8.05,
    evidence: 'After श्री, श्रीमती, डॉ...',
  },
  {
    category: 'name',
    // No label or title: the small Hindi model says these words are a name.
    pattern: /(?!)/g,
    find: (text) => findHindiNames(text).filter((h) => h.how === 'model'),
    validate: () => 'format-only',
    priority: 8.3,
    evidence: 'Looks like a Hindi name',
  },
  {
    category: 'address',
    pattern: /(?!)/g,
    find: (text) => findHindiAddresses(text).filter((h) => h.how === 'label'),
    validate: () => 'format-only',
    priority: 8,
    evidence: 'Next to a Hindi address label',
  },
  {
    category: 'address',
    pattern: /(?!)/g,
    find: (text) => findHindiAddresses(text).filter((h) => h.how === 'pin'),
    validate: () => 'format-only',
    priority: 8.1,
    evidence: 'Real PIN code in a Hindi address',
  },
  {
    category: 'account_id',
    // "खाता संख्या: 210418887017", "पंजीकरण क्रमांक UP/2026/00418"
    pattern: hindiLabelled(HINDI_ACCOUNT_LABELS, ANY_ID),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    priority: 0.9,
    evidence: 'Next to a Hindi label',
  },
  {
    category: 'account_id',
    // OCR only: the same with a digit or two lost, or stuck to the label ("Na:021/22085/46325").
    pattern: /(?<![\d/])\d{2,4}\/\d{4,5}\/\d{4,5}(?![\d/])/g,
    validate: (m) => (/^\d+\/\d{4}\/\d{4}$/.test(m) ? null : 'format-only'),
    priority: 0.92,
    ocrOnly: true,
    evidence: 'Aadhaar enrolment number',
  },
  {
    category: 'aadhaar',
    // OCR only: a number alone on its line, broken in odd places ("8683 19 99 6540").
    pattern: /(?<=^|\n)[ \t]*([2-9](?:[ -]{0,3}\d){11})[ \t]*(?=\n|$)/dg,
    group: 1,
    validate: (m) => (ocrAadhaar(m) ? 'format-and-checksum' : null),
    priority: 2.2,
    ocrOnly: true,
  },
  {
    category: 'aadhaar',
    // OCR only: one digit misread breaks the checksum, but the number is still
    // readable by eye. Next to an Aadhaar label, or alone on its line on an
    // Aadhaar card, it is suggested without the check.
    pattern: /(?!)/g,
    find: (text) => {
      const label = /(?:[Aa]adh?aa?r|AADHAAR|आधार)[^\d\n]{0,30}\n?[^\d\n]{0,6}(\d(?:[ -]{0,3}\d){9,12})(?!\d|[ -]\d|\/)/dg;
      const hits = [...text.matchAll(label)].map((m) => ({ start: m.indices![1]![0], end: m.indices![1]![1] }));
      if (/आधार|[Aa]adhaar|विशिष्|Unique Identification/.test(text)) {
        for (const m of text.matchAll(/(?<=^|\n)[ \t]*(\d{4} ?\S? ?\d{4} ?\S? ?\d{4})[ \t]*(?=\n|$)/dg)) hits.push({ start: m.indices![1]![0], end: m.indices![1]![1] });
      }
      return hits;
    },
    validate: () => 'format-only',
    priority: 2.3,
    ocrOnly: true,
    evidence: 'Looks like an Aadhaar number',
  },
  {
    category: 'name',
    // OCR only: "C/O" is often stuck to the name, or its stroke read as a letter ("C/OManoj Sharma", "CIO Vijay Mishra").
    pattern: new RegExp(`(?<![A-Za-z0-9])[SDWCsdwc][/I|l][O0o][.:]?[ \\t]?(?:[a-z](?=[A-Z]))?(${NAME_WORD}(?: ${NAME_WORD}){1,3}|[a-z]{3,}(?: ${NAME_WORD}){1,3}|${NAME_WORD}(?=[ \\t]*,))`, 'gd'),
    group: 1,
    validate: (m) => validName(m, true),
    priority: 8.03,
    ocrOnly: true,
    evidence: 'After S/O, D/O, W/O or C/O',
  },
  {
    category: 'account_id',
    // The number of an Aadhaar application: 1234/12345/12345, on every Aadhaar letter.
    pattern: /(?<![\d/])\d{4}\/\d{5}\/\d{5}(?![\d/])/g,
    validate: () => 'format-only',
    priority: 0.91,
    evidence: 'Aadhaar enrolment number',
  },
  {
    category: 'phone',
    pattern: hindiLabelled(HINDI_PHONE_LABELS, '\\+?\\(?\\d[\\d ().-]{5,18}\\d'),
    group: 1,
    validate: (m) => {
      const n = m.replace(/\D/g, '').length;
      return n >= 7 && n <= 15 ? 'format-only' : null;
    },
    priority: 5.4,
  },
  {
    category: 'dob',
    // OCR only: a date alone on its line of a Hindi form, old enough to be a
    // birth date. The label beside it is often what was misread.
    pattern: /(?!)/g,
    find: (text) =>
      (text.match(/[\u0904-\u0939]/g)?.length ?? 0) < 20
        ? []
        : [...text.matchAll(/(?<=^|\n)[ \t]*((?:0?[1-9]|[12]\d|3[01])([/.-])(?:0?[1-9]|1[0-2])\2(?:19[2-9]\d|200\d|201[0-5]))[ \t]*(?=\n|$)/dg)].map((m) => ({
            start: m.indices![1]![0],
            end: m.indices![1]![1],
          })),
    validate: () => 'format-only',
    priority: 7.2,
    ocrOnly: true,
    evidence: 'Old enough to be a birth date',
  },
  {
    category: 'dob',
    // Older Aadhaar cards print only the year: "जन्म वर्ष / Year of Birth : 1985".
    pattern: /(?:जन्म ?(?:का ?)?वर्ष|(?<![A-Za-z])[Yy]ear ?of ?[Bb]irth|YEAR ?OF ?BIRTH)[^\d\n]{0,30}\n?[^\d\n]{0,10}((?:19|20)\d{2})(?![\d/.-])/dg,
    group: 1,
    validate: () => 'format-only',
    priority: 7.1,
  },
  {
    category: 'name',
    // OCR only: on ID cards the "Name" label is often unreadable (small,
    // bilingual, patterned background), but the name itself is a line of 2-4
    // capitalised words. Card headings are excluded.
    pattern: /(?<=^|\n)[ \t]*([A-Z]{2,}(?: [A-Z]{1,}\.?){1,3})[ \t]*[^A-Za-z\n]{0,3}(?=\n|$)/gd,
    group: 1,
    validate: (m) => {
      const words = m.replace(/\./g, '').split(' ');
      if (words.some((w) => CARD_WORDS.has(w))) return null;
      return words.filter((w) => w.length >= 2).length >= 2 ? 'format-only' : null;
    },
    priority: 8.5,
    ocrOnly: true,
    evidence: 'Capitals on a card',
  },
];
