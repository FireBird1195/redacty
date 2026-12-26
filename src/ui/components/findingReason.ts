import type { DetectionCandidate } from '../../types/detection';

/** Why a suggestion was made, in a few words ("checksum valid", "next to its label"). */
export function reason(c: DetectionCandidate): string {
  // Lower-case the first letter to follow "Page 1, …", but not an acronym ("PIN code …").
  if (c.evidence) return /^[A-Z][A-Z]/.test(c.evidence) ? c.evidence : c.evidence.charAt(0).toLowerCase() + c.evidence.slice(1);
  if (c.category === 'layout') return 'you hid this spot before';
  if (c.category === 'barcode') return 'code decoded';
  if (c.category === 'image') return 'image area';
  if (c.validation === 'format-and-checksum') return 'checksum valid';
  return c.category === 'name' || c.category === 'dob' ? 'next to its label' : 'format matches';
}
