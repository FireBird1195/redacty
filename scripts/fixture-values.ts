/**
 * Known fake sensitive values planted in the synthetic test PDFs.
 *
 * All values are invented for testing. Never put real identity numbers in
 * this repository. Later phases use this list to check that detection finds
 * them and that exported files no longer contain them.
 */
export const FAKE = {
  name: 'Asha Testuser',
  email: 'asha.testuser@example.com',
  pan: 'ABCPT1234Q',
  aadhaar: '2345 6789 0124', // check digit is set by make-fixtures (Verhoeff)
  phoneIndia: '+91 98765 43210',
  creditCard: '4111 1111 1111 1111', // the well-known Visa test number (passes Luhn)
  ssnUs: '123-45-6789', // publicly known, never issued
  // Decoys that look similar but should not be treated as valid:
  creditCardBadLuhn: '4111 1111 1111 1112',
  aadhaarStartsWith1: '1234 5678 9012',
  salary: 'INR 18,40,000',
} as const;

export const FIXTURE_PASSWORD = 'redacty-test';
