/**
 * A file name cut to fit a small label. Scans and phone photos often share a
 * beginning ("IMG_20261227_…"), so the middle goes and both ends stay. The
 * extension says little next to a picture of the page, so it goes first.
 */
export function shortName(name: string, most = 12): string {
  const bare = name.replace(/\.[a-z0-9]{2,5}$/i, '') || name;
  const letters = [...bare];
  if (letters.length <= most) return bare;
  const end = Math.floor((most - 1) * 0.4);
  return `${letters.slice(0, most - 1 - end).join('').trimEnd()}…${letters.slice(-end).join('').trimStart()}`;
}
