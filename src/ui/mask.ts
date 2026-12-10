import type { DetectionCandidate } from '../types/detection';

/**
 * Hides most of a value in the findings list, so someone looking over your
 * shoulder can't read it. Enough is kept to recognise it: the first and last
 * few characters. Separators (spaces, slashes, dashes, @) stay visible so the
 * shape is still recognisable.
 */
export function maskValue(text: string, category: DetectionCandidate['category']): string {
  if (category === 'barcode' || category === 'image') {
    const colon = text.indexOf(': ');
    return colon === -1 ? text : `${text.slice(0, colon)}: ${maskValue(text.slice(colon + 2), 'long_number')}`;
  }
  const chars = [...text];
  const significant = chars.filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
  const keepStart = significant <= 6 ? 1 : category === 'name' || category === 'address' ? 1 : 3;
  const keepEnd = significant <= 6 ? 1 : category === 'name' || category === 'address' ? 0 : 2;
  let seen = 0;
  return chars
    .map((c) => {
      if (!/[\p{L}\p{N}]/u.test(c)) return c;
      seen++;
      return seen <= keepStart || seen > significant - keepEnd ? c : '•';
    })
    .join('');
}
