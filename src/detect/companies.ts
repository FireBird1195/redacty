import { COMMON_WORDS } from './commonWords';
import { GLOBAL_GIVEN, GLOBAL_SURNAMES } from './globalNameList';
import { GIVEN_NAMES, SURNAMES } from './indianNameList';

/**
 * Finds company and organisation names: "Globex Corporation", "Initech LLC",
 * "Bharosa Finance Private Limited", "Harborview Health Plan, Inc.",
 * "Mercy Valley Hospital", "Tidewater Federal Credit Union".
 *
 * A company name is a run of capitalised words on one line that ends in
 *  - a legal suffix (Inc, Corp, LLC, LLP, Ltd, Pvt Ltd, Limited, PLC, GmbH,
 *    AG, S.A., Pty, Co., Company): strong evidence on its own; or
 *  - an organisation word (Bank, Insurance, Hospital, Partners, Group,
 *    Industries, Technologies, Labs...): only when the words in front say
 *    whose it is: two that aren't generic, or one that isn't an everyday
 *    English word. So "Mercy Valley Hospital" and "Vandelay Industries"
 *    count; "Customer Services", "General Insurance" and "Blood Group" don't.
 *
 * Connectors inside a name are allowed ("Star Health and Allied Insurance",
 * "Bank of Baroda" is caught by its suffix-less form only with a label).
 * Capitalisation is required: "a Delaware corporation" is not a name.
 *
 * Like every suggestion here, it suggests; the person decides.
 */

export interface CompanyHit {
  start: number;
  end: number;
  /** True when the name ends in a legal suffix like Ltd or Inc. */
  legal: boolean;
}

// Legal forms. Matched on the token with its full stop removed.
const LEGAL = new Set(
  'Inc Incorporated INC Corp Corporation CORP CORPORATION LLC LLP LP Ltd LTD Limited LIMITED PLC plc Plc GmbH GMBH AG SA S.A NV N.V BV B.V Pty PTY Co CO Company COMPANY SpA S.p.A Srl S.r.l SAS SARL Oy AB KK LLC. L.L.C L.L.P'.split(' '),
);
// "Pvt", "Private" and "Co" lead into another legal word ("Pvt Ltd", "Private Limited", "Co. Ltd.").
const LEGAL_LEAD = new Set('Pvt PVT Private PRIVATE Pte PTE Co CO'.split(' '));

// Organisation words: the last word of many company and institution names.
// FIRM words name an organisation ("Vandelay Industries", "Mercy Valley
// Hospital"). KIND words also name a kind of product or service ("Pet
// Insurance", "Preventive Services", "Renewable Energy"), so a name ending in
// one counts only with a legal suffix or a label.
const FIRM_WORDS = 'Bank Bancorp Hospital Hospitals Partners Partnership Group Holdings Industries Enterprises Associates Laboratories Labs Pharmaceuticals Pharma Motors Traders Trading Exports Textiles Constructions Builders Developers Realty Properties Studios Airlines Airways Foundation University College Institute Society Union Agency Agencies Couriers Interiors Club Stall Emporium Bhandar Jewellers Jewelers Sweets Caterers Medicals Electricals Opticals Tailors Travels Chemists Finserv Bros Brothers Sons';
const ORG_WORD_LIST = FIRM_WORDS;
const KIND_WORDS = new Set(
  'Insurance Assurance Services Solutions Systems Software Technologies Technology Tech Analytics Logistics Securities Capital Ventures Finance Financial Investments Consulting Consultants Diagnostics Healthcare Media Communications Telecom Energy Power Steel Chemicals Foods Beverages Brands Retail Stores Mart Management Engineering Electronics Networks Automotive Infra Infrastructure Construction Mutual Fund Funds'
    .split(' ')
    .flatMap((w) => [w, w.toUpperCase()]),
);
const ORG_WORDS = new Set(ORG_WORD_LIST.split(' ').flatMap((w) => [w, w.toUpperCase()]));

// Words that say what kind of thing something is, not whose: a name made
// only of these ("Customer Services", "General Insurance", "Medical Center")
// is a heading or a department.
const GENERIC = new Set(
  `customer client human resources financial health medical life general home motor travel our your the their his her its
online internet mobile net private personal retail corporate business investment investments emergency internal information
technology data professional support legal claims claim member members patient patients billing account accounts shared global
national international regional local central state federal public community family primary senior managed total premium standard
term plan plans policy annual new first best other main head regd registered office branch department dept division unit team
services service care credit building co-operative cooperative co-op coop urban rural agricultural development commercial
industrial mutual allied united joint children womens women's children's memorial city county district municipal government
govt india indian american british us usa uk insurance bank hospital company limited ltd pvt inc group partners trust society
union fund funds center centre institute university college school academy multispeciality multi-speciality super speciality
specialty diagnostic diagnostics pathology research science sciences security securities wealth asset assets money cash card cards
payment payments loan loans tax taxes income revenue pension provident employee employees employer staff workers labour labor
north south east west northern southern eastern western great greater grand royal saint st st. sri shri`.split(/\s+/),
);

// Words that come before a company name, never inside one: labels and headings.
const STOP = new Set(
  'account accounts statement details name names address employer insurer from to by dear re subject regd registered office client customer holder nominee payee payer demat folio policy member patient date for with at via between and/or'.split(' '),
);

const CONNECTORS = new Set(['&', 'and', 'of', 'the', 'for', 'de', 'du', 'la', 'e', 'y', 'und']);

interface Tok {
  /** Position in the token list. */
  k: number;
  start: number;
  end: number;
  raw: string;
  /** Without a trailing full stop. */
  bare: string;
}

const isCap = (t: Tok) => /^(?:[A-Z0-9][A-Za-z0-9'’&.-]*)$/.test(t.raw) && /[A-Za-z]/.test(t.raw);
const isLegal = (t: Tok) => LEGAL.has(t.bare) || LEGAL.has(t.raw);
// "plc" is written in lower case; every other suffix is capitalised.
const legalWord = (t: Tok) => (isCap(t) || t.bare === 'plc') && isLegal(t);
// "Center", "Clinic" and "System" name an organisation after a medical word ("Regional Medical Center").
const CARE_END = new Set(['Center', 'Centre', 'Clinic', 'Clinics', 'System', 'Network', 'CENTER', 'CENTRE', 'CLINIC', 'SYSTEM']);
const CARE_LEAD = /^(?:Medical|Health|Healthcare|Diagnostic|Eye|Dental|Cancer|Heart|Surgical|Rehabilitation|Fertility|Imaging|Trauma|MEDICAL|HEALTH|DENTAL|EYE)$/;
let toksRef: Tok[] = [];
const isOrgWord = (t: Tok) => ORG_WORDS.has(t.bare) || (CARE_END.has(t.bare) && t.k > 0 && CARE_LEAD.test(toksRef[t.k - 1].bare));

const OF_FORM = /(?<![A-Za-z])(?:(?:[A-Z][a-z]+|[A-Z]{2,})[ \t]){0,3}(?:Bank|BANK|University|UNIVERSITY|College|Institute|Hospital|Corporation|CORPORATION|Company|COMPANY|Society|Trust)[ \t]+(?:of|OF)[ \t]+(?:the[ \t]+|THE[ \t]+)?(?:[A-Z][a-z]+|[A-Z]{2,})(?:[ \t](?:[A-Z][a-z]+|[A-Z]{2,})){0,2}(?![A-Za-z])/g;

/** A surname or first name from the name lists, not an everyday word ("Burgess", "Turner", "Kumar"). */
function personName(w: string): boolean {
  const parts = w.split('-');
  return parts.every((p) => (GLOBAL_SURNAMES.has(p) || SURNAMES.has(p) || GLOBAL_GIVEN.has(p) || GIVEN_NAMES.has(p)) && !COMMON_WORDS.has(p));
}

/** "Eleanor Whitcombe": a first name that isn't an everyday word, then a capitalised word. */
function isPersonBefore(first: Tok, second: Tok): boolean {
  const given = first.bare.toLowerCase();
  return isCap(first) && isCap(second) && (GLOBAL_GIVEN.has(given) || GIVEN_NAMES.has(given)) && !COMMON_WORDS.has(given) && !COMMON_WORDS.has(second.bare.toLowerCase());
}

let last: { text: string; hits: CompanyHit[] } | null = null;

export function findCompanies(text: string): CompanyHit[] {
  if (last?.text === text) return last.hits;
  const toks: Tok[] = [];
  for (const m of text.matchAll(/[A-Za-z0-9][A-Za-z0-9'’&.-]*|&/g)) {
    const raw = m[0];
    // A sentence-ending full stop isn't part of a word, but "Inc." and "Co." keep theirs.
    // "ABC Corporation's": the possessive isn't part of the name.
    const bare = raw.replace(/['’]s$/, '').replace(/\.+$/, '');
    toks.push({ k: toks.length, start: m.index, end: m.index + raw.length, raw, bare });
  }
  toksRef = toks;
  // Separator between token k-1 and k.
  const gap = (k: number) => text.slice(toks[k - 1].end, toks[k].start);
  const spaceGap = (k: number) => /^[ \t]{1,3}$/.test(gap(k));

  const hits: CompanyHit[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const legal = legalWord(t) && !LEGAL_LEAD.has(t.bare);
    const coLtd = (t.bare === 'Co' || t.bare === 'CO') && t.raw.endsWith('.');
    const org = isCap(t) && isOrgWord(t);
    const kind = isCap(t) && KIND_WORDS.has(t.bare);
    if (!legal && !org && !coLtd && !kind) continue;
    // The name ends here only if the next word doesn't carry on the suffix
    // ("Co." then "Ltd.", "Insurance" then "Company", "Pvt" then "Ltd").
    const nx = toks[i + 1];
    if (nx && (spaceGap(i + 1) || /^,[ \t]?$/.test(gap(i + 1))) && isCap(nx) && (isLegal(nx) || LEGAL_LEAD.has(nx.bare) || isOrgWord(nx))) continue;
    // Another capitalised word straight after makes it something else: "Bank Statements", "Group Segment", "Hospital Road".
    if (!legal && !coLtd && !t.raw.endsWith('.') && nx && spaceGap(i + 1) && isCap(nx) && !isLegal(nx)) continue;

    // Walk back over the suffix words, then the name words.
    let j = i;
    let isLegalName = legal || coLtd;
    while (j > 0) {
      const p = toks[j - 1];
      const g = gap(j);
      const commaOk = /^,[ \t]?$/.test(g) && (isLegal(toks[j]) || toks[j].bare === 'Inc');
      if (!(spaceGap(j) || commaOk)) break;
      if (isCap(p) && (isLegal(p) || LEGAL_LEAD.has(p.bare) || isOrgWord(p))) {
        if (isLegal(p) || LEGAL_LEAD.has(p.bare)) isLegalName = true;
        j--;
        continue;
      }
      break;
    }
    const suffixStart = j;
    // Written in capitals? Judged by the words before an abbreviation like
    // "LLC", which is in capitals either way ("Cardinal Way Pharmacy LLC").
    const caseWords = toks.slice(suffixStart, i + 1).filter((x) => !/^[A-Z.]{2,5}$/.test(x.bare) || x.bare === 'INC' || x.bare === 'LTD');
    const lead = caseWords.length ? caseWords : suffixStart > 0 ? [toks[suffixStart - 1]] : [];
    const allCaps = lead.length > 0 && lead.every((x) => !/[a-z]/.test(x.raw) && x.bare.length > 1);
    let n = 0;
    while (j > 0 && n < 6) {
      const p = toks[j - 1];
      // "Harborview Health Plan, Inc.": a comma may sit before the legal suffix.
      const commaBeforeLegal = n === 0 && j === suffixStart && /^,[ \t]?$/.test(gap(j)) && /^(?:Inc|INC|LLC|LLP|L\.?P|Ltd|LTD|Corp|CORP|PLC|plc)$/.test(toks[j].bare);
      if (!spaceGap(j) && !commaBeforeLegal) break;
      // A full stop ends a sentence ("Fees. The Company"), except after an
      // initial or a short form inside a name ("St. Brigid", "J. Crew").
      if (p.raw.endsWith('.') && !/^(?:[A-Z]|St|Mt|Ft|Dr|Bros|Intl|Natl|Mfg)\.$/.test(p.raw)) break;
      if (STOP.has(p.bare.toLowerCase())) break;
      // A name in capitals ends where Title Case words start: "Demat Account SBICAP SECURITIES LIMITED".
      if (allCaps && isCap(p) && /[a-z]/.test(p.raw)) break;
      // "X Interiors and Asha Kiran Hospital": a connector after another company's suffix starts a new name.
      if (CONNECTORS.has(p.raw) && j - 2 >= 0 && (isOrgWord(toks[j - 2]) || isLegal(toks[j - 2]))) break;
      // "Eleanor Whitcombe and Harrowgate Logistics Ltd": a person and a company, the two sides of a contract.
      if (/^(?:and|&)$/i.test(p.raw) && n > 0 && j - 3 >= 0 && spaceGap(j - 1) && spaceGap(j - 2) && isPersonBefore(toks[j - 3], toks[j - 2])) break;
      if (isCap(p) || (CONNECTORS.has(p.raw) && j - 1 > 0 && n > 0)) {
        j--;
        n++;
        continue;
      }
      break;
    }
    // Don't start on a connector ("and Globex Corporation"), but "The" in capitals is part of a name ("THE UNIVERSAL INSURANCE COMPANY").
    while (j < suffixStart && CONNECTORS.has(toks[j].raw.toLowerCase()) && !(toks[j].raw === 'THE' || (toks[j].raw === 'The' && j + 1 < suffixStart))) j++;
    // "Bank HDFC Bank": the label of a table row, then the name.
    if (i - j >= 2 && toks[j].bare === t.bare && j < suffixStart - 1) j++;
    const core = toks.slice(j, suffixStart).filter((x) => !CONNECTORS.has(x.raw.toLowerCase()));
    // A label at the start of the line ("Insurer Globex Ltd" never happens; "Employer: X" stops at the colon).
    // Only suffix words ("CONSULTING", "Mutual Insurance Company"): a kind of business, not a name.
    if (core.length === 0) continue;
    const plain = (x: Tok) => x.bare.toLowerCase().replace(/['’]s?$/, '');
    const distinctive = core.filter((x) => !GENERIC.has(plain(x)) && !/^\d+$/.test(x.bare) && x.bare.length >= 2);
    if (distinctive.length === 0) continue;
    // Without a legal suffix, one word must be more than an everyday word: "Mercy Valley Hospital", not "Small and Medium-sized Enterprises".
    if (!isLegalName && distinctive.every((x) => COMMON_WORDS.has(plain(x)))) continue;
    // A kind of business ("Securities", "Insurance") after a person's name is a firm: "Burgess-Turner Securities".
    // After anything else ("Pet Insurance", "Preventive Services") it is a product or a department.
    if (!isLegalName && !org && !distinctive.some((x) => personName(plain(x)))) continue;
    // A heading in capitals that happens to end in an organisation word
    // ("FINAL BILL OF HOSPITAL") is not a name: needs a legal suffix then.
    if (!isLegalName && core.every((x) => x.bare === x.bare.toUpperCase()) && core.length > 3) continue;
    hits.push({ start: toks[j].start, end: t.end, legal: isLegalName });
  }
  // "Bank of America", "State Bank of India", "University of Oxford", "Life Insurance Corporation of India".
  for (const m of text.matchAll(OF_FORM)) {
    const start = m.index;
    const end = start + m[0].length;
    if (hits.some((h) => h.start < end && start < h.end)) {
      for (const h of hits) if (h.start < end && start < h.end) [h.start, h.end] = [Math.min(h.start, start), Math.max(h.end, end)];
    } else hits.push({ start, end, legal: false });
  }
  last = { text, hits };
  return hits;
}

/** True when a whole value reads as a company name (used to keep companies out of the name rules). */
export function looksLikeCompany(value: string): boolean {
  const hits = findCompanies(value);
  return hits.some((h) => h.end - h.start >= value.trim().length - 2);
}
