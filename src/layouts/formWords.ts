import { clean } from './words';

/**
 * Words printed on forms, payslips, bills, statements and letters. A saved
 * layout may always keep these, because they say what a field is, never whose
 * it is. Any other word is kept only under the stricter rule in store.ts.
 */
export const FORM_WORDS = new Set(
  `a/c aadhaar aadhar abn above abha account accounts acct activity address adjustments admission admitted advance advice age
  agreement allowance allowances amount amounts and annual applicant application applied approved arrears as assessment at attendance
  authorised authorized authority balance bank base basic batch below beneficiary bill billed billing birth block blood board bonus branch
  brought building business buyer by candidate card cash category cell centre center certificate charge charges cheque cif claim
  class client clinic closing code college commission company compensation computer confidential consignee contact contribution
  conveyance copy cost country course cover credit credited currency current customer daily data date dated day days debit dear dearness
  deduction deductions deductee deductor delivery demat department dependent deposit description designation details diagnosis
  digital discharge discount district division dob doctor document doe doj due duration duty earned earning earnings education
  effective electricity email emergency emp employee employer employment enclosed end entitlement epf eps esi esic exam examination
  expenses expiry extra family father father's fathers fax fee fees fee's female final financial first fiscal floor folio for form
  from full fund gender general generated generation gmt grade grand gratuity gross group gst gstin guardian head health hereby holder hospital
  hours house hra husband id identification identity ifsc in incentive income india information initial insurance insured
  interest invoice is issue issued item items job joining kindly last leave leaves legal letter licence license lic
  limit line list loan location lop lta ltd made male manager marital mark marks married maximum medical member membership
  memo message micr middle minimum mobile mode month monthly mother mother's name narration nationality net new nil no nominee
  not note notes notice number occupation of offer office officer official on opening or order organisation organization other others
  our outstanding overtime paid pan parent particulars passport patient pay payable payee payer payment payments payroll payslip pay-slip
  pension per percentage performance period permanent person personal pf phone pin place plan please plot point policy position post postal
  premium prepared present previous private product professional profile project provident purchase purpose qty quantity
  rate received receipt recipient record records reference ref regards registered registration regular reimbursement relation
  relationship remarks remuneration rent report request reservation residential resident result roll rs rupees salary sale
  schedule school score second section semester seller serial service services sex shift shipping sign signature signatory
  signed single sincerely sir slip social sort special spouse staff standard start state statement status statutory street student
  sub subject subscriber subtotal sub-total sum summary supplier supply surname take tan tax taxable tds tel telephone term terms test
  the this through time title to total town transaction transactions transfer travel tuition type uan unit university
  unpaid upi used user vacation valid value vat vehicle vendor verified visit voter wages website week weekly
  wife with withdrawal work worked working year yearly you your zip ytd`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * The same for forms in Hindi: labels, never a value. Kept the way words on a
 * page are compared (words.ts), which drops a vowel sign at a word's end.
 */
export const HINDI_FORM_WORDS = new Set(
  `नाम पूरा पिता माता पति पत्नी का की के को से में और या एवं तथा हेतु द्वारा पता स्थायी वर्तमान निवास जन्म तिथि दिनांक आयु उम्र लिंग
  पुरुष महिला मोबाइल फोन फ़ोन दूरभाष संपर्क ईमेल संख्या नंबर नम्बर क्रमांक क्रम अनुक्रमांक आधार पैन कार्ड राशन बैंक खाता खाताधारक धारक
  शाखा कोड राशि रुपये कुल भुगतान शुल्क ब्याज जमा शेष वेतन भत्ता कटौती मूल माह वर्ष दिन पर्ची रसीद बिल पंजीकरण पंजीयन नामांकन आवेदन आवेदक
  प्रमाण पत्र प्रमाणपत्र ग्राहक उपभोक्ता सदस्य कर्मचारी पदनाम विभाग कार्यालय अधिकारी हस्ताक्षर मुहर सील जिला ज़िला राज्य तहसील ग्राम
  गांव गाँव डाकघर थाना ब्लॉक वार्ड मकान पिन पिनकोड जाति वर्ग धर्म व्यवसाय शिक्षा विद्यालय परिवार मुखिया संरक्षक अभिभावक नामिनी नॉमिनी विवरण
  टिप्पणी प्रकार स्थान भारत सरकार पहचान मतदाता निर्वाचक मीटर कनेक्शन पॉलिसी पासबुक पेंशन लाइसेंस`
    .split(/\s+/)
    .map(clean),
);
