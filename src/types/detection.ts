import type { SelectableWord } from '../geometry/textSelect';
import type { PageIndex } from './pdf';
import type { NormalizedRect } from './redaction';

export type DetectionCategory =
  | 'email'
  | 'pan'
  | 'aadhaar'
  | 'phone_in'
  | 'phone'
  | 'credit_card'
  | 'ssn_us'
  | 'dob'
  | 'name'
  | 'company'
  | 'barcode'
  | 'image'
  | 'demat'
  | 'account_id'
  | 'medical_id'
  | 'national_id'
  | 'masked_id'
  | 'gstin'
  | 'passport'
  | 'voter_id'
  | 'driving_licence'
  | 'vehicle'
  | 'upi'
  | 'ifsc'
  | 'iban'
  | 'abha'
  | 'address'
  | 'long_number'
  /** The same spot as in an earlier file (src/layouts). */
  | 'layout'
  /** A place the person searched for (never suggested by itself). */
  | 'found';

/**
 * How much evidence we have. Never "verified": a matching format or checksum
 * does not prove an identifier is real or belongs to anyone.
 */
export type ValidationLevel = 'format-only' | 'format-and-checksum';

export interface DetectionCandidate {
  id: string;
  page: PageIndex;
  category: DetectionCategory;
  /** The matched text, kept in memory only so the user can judge it. Never logged or sent. */
  matchedText: string;
  /** One identifier can span several text pieces or lines, so several rects. */
  rects: NormalizedRect[];
  validation: ValidationLevel;
  /** Found by reading an image with OCR. OCR can misread characters. */
  fromImage?: boolean;
  /** Evidence label when the category's usual one doesn't apply. */
  evidence?: string;
}

export type PageTextStatus = 'has-text' | 'no-text' | 'error';

export interface ScanResult {
  candidates: DetectionCandidate[];
  /** Per page, whether text could be read. 'no-text' usually means a scan. */
  pageText: PageTextStatus[];
  /** Per page, areas drawn as images (photos, scanned cards, QR codes). */
  imageRegions: NormalizedRect[][];
  /** Per page and image: true when page text is written over the image (a background, not a photo). */
  textOverImage?: boolean[][];
  /**
   * Per page: true when its text can't be trusted on its own (Hindi, or letters
   * the PDF doesn't explain), so the page is also read as a picture.
   */
  alsoReadAsPicture?: boolean[];
  /** The words on the first pages, for finding the same spots as in other files. */
  words?: SelectableWord[][];
}

export const CATEGORY_LABELS: Record<DetectionCategory, string> = {
  pan: 'PAN',
  aadhaar: 'Aadhaar number',
  phone_in: 'Indian phone number',
  phone: 'Phone number',
  email: 'Email address',
  credit_card: 'Card number',
  ssn_us: 'US Social Security number',
  dob: 'Date of birth',
  name: 'Name',
  company: 'Company or organisation',
  barcode: 'QR code or barcode',
  image: 'Photo or image',
  demat: 'Demat account, DP or client ID',
  account_id: 'Account, policy or member number',
  medical_id: 'Medical record or patient number',
  national_id: 'ID number (SSN, NI, tax ID...)',
  masked_id: 'Partly hidden ID',
  gstin: 'GSTIN',
  passport: 'Passport number',
  voter_id: 'Voter ID',
  driving_licence: 'Driving licence',
  vehicle: 'Vehicle number',
  upi: 'UPI ID',
  ifsc: 'IFSC (bank branch code)',
  iban: 'IBAN',
  abha: 'ABHA health ID',
  address: 'Address',
  long_number: 'Other long number',
  layout: 'Same spot as before',
  found: 'What you searched for',
};

/** Display order: Indian identifiers first, as agreed in Phase 1. */
export const CATEGORY_ORDER: DetectionCategory[] = [
  'layout',
  'name',
  'company',
  'dob',
  'address',
  'pan',
  'aadhaar',
  'passport',
  'voter_id',
  'driving_licence',
  'phone_in',
  'phone',
  'email',
  'upi',
  'demat',
  'account_id',
  'medical_id',
  'ifsc',
  'credit_card',
  'iban',
  'gstin',
  'abha',
  'vehicle',
  'ssn_us',
  'national_id',
  'masked_id',
  'long_number',
  'barcode',
  'image',
];
