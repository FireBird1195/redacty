/**
 * Checksum validators. A checksum is a digit calculated from the other digits,
 * built into some identifiers so typos can be caught. If the maths doesn't
 * work out, the number is almost certainly not a real identifier of that type.
 * If it does work out, that's evidence, not proof: random numbers pass by chance
 * (1 in 10 for both checks here).
 */

const digitsOnly = (s: string) => s.replace(/\D/g, '');

/** Luhn check, used by payment card numbers. */
export function luhnValid(input: string): boolean {
  const digits = digitsOnly(input);
  if (digits.length < 12) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

// Verhoeff algorithm tables (dihedral group D5), used by Aadhaar.
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** Verhoeff check over a full number including its check digit. */
export function verhoeffValid(input: string): boolean {
  const digits = digitsOnly(input);
  if (digits.length === 0) return false;
  let c = 0;
  const rev = digits.split('').reverse();
  for (let i = 0; i < rev.length; i++) c = D[c][P[i % 8][Number(rev[i])]];
  return c === 0;
}

/**
 * Aadhaar: 12 digits, first digit 2-9, valid Verhoeff check digit.
 * Also rejects all-same digits (like 2222 2222 2222), which are placeholders.
 */
export function aadhaarValid(input: string): boolean {
  const d = digitsOnly(input);
  return d.length === 12 && /^[2-9]/.test(d) && !/^(\d)\1{11}$/.test(d) && verhoeffValid(d);
}

/**
 * PAN structure: AAAAA9999A. The 4th letter is the holder type:
 * P person, C company, H Hindu undivided family, F firm, A association,
 * T trust, B body of individuals, L local authority, J artificial juridical
 * person, G government. PAN has no public checksum.
 */
export const PAN_HOLDER_TYPES = 'PCHFATBLJG';

const BASE36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * GSTIN check character (the 15th). Each of the first 14 characters is
 * turned into a number 0-35, alternately multiplied by 1 and 2, and the
 * base-36 digits of each product are added up. Published by GSTN.
 */
export function gstinValid(input: string): boolean {
  const s = input.replace(/\s/g, '').toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  const state = Number(s.slice(0, 2));
  if (!((state >= 1 && state <= 38) || state === 97 || state === 99)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = BASE36.indexOf(s[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return BASE36[(36 - (sum % 36)) % 36] === s[14];
}

/** IBAN check (ISO 13616): move the first four characters to the end, letters become 10-35, mod 97 must be 1. */
export function ibanValid(input: string): boolean {
  const s = input.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = BASE36.indexOf(ch);
    for (const d of String(v)) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

/** At least this many digits, so labels followed by words ("Account Type") are skipped. */
export const hasDigits = (s: string, n: number) => (s.match(/\d/g)?.length ?? 0) >= n;

/** US bank routing (ABA) number: 9 digits, weights 3, 7, 1 repeating, sum divisible by 10. */
export function abaValid(input: string): boolean {
  const d = digitsOnly(input);
  if (d.length !== 9 || /^0{9}$/.test(d)) return false;
  const w = [3, 7, 1, 3, 7, 1, 3, 7, 1];
  return [...d].reduce((s, c, i) => s + Number(c) * w[i], 0) % 10 === 0;
}

/** NHS number (England, Wales, Isle of Man): 10 digits, mod 11 check digit (weights 10 down to 2). */
export function nhsValid(input: string): boolean {
  const d = digitsOnly(input);
  if (d.length !== 10 || /^(\d)\1{9}$/.test(d)) return false;
  const sum = [...d.slice(0, 9)].reduce((s, c, i) => s + Number(c) * (10 - i), 0);
  const check = 11 - (sum % 11);
  if (check === 10) return false;
  return (check === 11 ? 0 : check) === Number(d[9]);
}

/** Canadian Social Insurance Number: 9 digits, Luhn check, never starting with 0 or 8. */
export function sinValid(input: string): boolean {
  const d = digitsOnly(input);
  if (d.length !== 9 || /^[08]/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let n = Number(d[i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}
