import type { DetectionCandidate } from '../../types/detection';

/** Why a suggestion was made, in a few words ("checksum valid", "next to its label"). */
export function reason(c: DetectionCandidate): string {
  if (c.evidence) return c.evidence.charAt(0).toLowerCase() + c.evidence.slice(1);
  if (c.category === 'barcode') return 'code decoded';
  if (c.category === 'image') return 'image area';
  if (c.validation === 'format-and-checksum') return 'checksum valid';
  return c.category === 'name' || c.category === 'dob' ? 'next to its label' : 'format matches';
}
