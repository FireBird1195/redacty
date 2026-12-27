/**
 * A file name in two parts for a small label: the first may be cut short, the
 * last few letters always show. Scans and phone photos often share a beginning
 * ("IMG_20261227_…"), and only the end tells them apart. The extension says
 * little next to a picture of the page, so it goes.
 */
export function splitName(name: string): [start: string, end: string] {
  const bare = name.replace(/\.[a-z0-9]{2,5}$/i, '') || name;
  const letters = [...bare];
  if (letters.length <= 10) return [bare, ''];
  return [letters.slice(0, -4).join(''), letters.slice(-4).join('')];
}
