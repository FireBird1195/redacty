import { newId } from '../lib/newId';
import { COMMON_WORDS } from '../detect/commonWords';
import { GLOBAL_GIVEN, GLOBAL_SURNAMES } from '../detect/globalNameList';
import { GIVEN_NAMES, SURNAMES } from '../detect/indianNameList';
import { looksLikeName } from '../detect/nameModel';
import { isPlaceName } from '../detect/pincodes';
import { FORM_WORDS, HINDI_FORM_WORDS } from './formWords';
import type { Layout, LayoutPage } from './types';

/**
 * Layouts the person chose to save: this device only.
 *
 * What is stored: the name they typed, box positions, the kinds of detail
 * they redact ("PAN"), and the form's own label words ("Employee name").
 * What is NEVER stored: the file, its name, or anything under a box.
 *
 * Which words are "the form's own"? A word is kept only if it is a common
 * form word (formWords.ts), or it was in the same place in at least two files
 * and is an everyday English word that isn't a person's or a place's name.
 * Being in two files isn't enough by itself: in two payslips of one person,
 * the employer, the branch and the manager are the same every month.
 */
const KEY = 'redacty:layouts';
export const MOST_LAYOUTS = 30;
export const LONGEST_NAME = 60;

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // blocked by the browser (private mode, policy)
  }
}

const nameLike = (t: string) => GIVEN_NAMES.has(t) || SURNAMES.has(t) || GLOBAL_GIVEN.has(t) || GLOBAL_SURNAMES.has(t) || looksLikeName(t);

const everyday = (t: string) => COMMON_WORDS.has(t) && !nameLike(t) && !isPlaceName(t);

const mayKeep = (t: string, files: number) => FORM_WORDS.has(t) || HINDI_FORM_WORDS.has(t) || (files >= 2 && everyday(t));

/** The layout with every word that could be somebody's detail taken out. */
export function withoutDetails(layout: Layout): Layout {
  const pages: Record<number, LayoutPage> = {};
  let n = 0;
  for (const [i, p] of Object.entries(layout.pages)) {
    pages[Number(i)] = {
      aspect: round(p.aspect),
      marks: p.marks.filter((m) => mayKeep(m.t, m.n)).map((m) => ({ t: m.t, x: round(m.x), y: round(m.y), n: 1 })),
      spots: p.spots
        .filter((s) => s.misses === 0)
        .map((s) => ({
          id: `s${n++}`,
          x: round(s.x),
          y: round(s.y),
          w: round(s.w),
          h: round(s.h),
          lines: s.lines,
          row0: round(s.row0),
          below: s.below,
          block: s.block,
          anchors: s.anchors
            .filter((a) => a.t.split(' ').every((t) => mayKeep(t, a.n)))
            .map((a) => ({ t: a.t, side: a.side, dx: round(a.dx), dy: round(a.dy), n: 1 })),
          misses: 0,
        })),
    };
  }
  return { id: layout.id, files: 1, kinds: [...layout.kinds], pages };
}

const round = (x: number) => Math.round(x * 1e5) / 1e5;

export function loadLayouts(s = storage()): Layout[] {
  try {
    const v = JSON.parse(s?.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter(isLayout) : [];
  } catch {
    return [];
  }
}

function isLayout(v: unknown): v is Layout {
  const l = v as Layout | null;
  return (
    !!l &&
    typeof l.id === 'string' &&
    typeof l.name === 'string' &&
    Array.isArray(l.kinds) &&
    typeof l.pages === 'object' &&
    l.pages !== null &&
    Object.values(l.pages).every((p) => Array.isArray(p?.marks) && Array.isArray(p?.spots) && p.spots.every((x) => Array.isArray(x?.anchors)))
  );
}

/** Returns false when the browser wouldn't store it (storage full or blocked). */
function write(layouts: Layout[], s: Storage | null): boolean {
  try {
    if (!s) return false;
    if (layouts.length === 0) s.removeItem(KEY);
    else s.setItem(KEY, JSON.stringify(layouts));
    return true;
  } catch {
    return false;
  }
}

/** Saves under a name; the same name replaces the earlier one. Null if it couldn't be stored. */
export function saveLayout(name: string, layout: Layout, now = Date.now(), s = storage()): Layout | null {
  const tidy = name.trim().replace(/\s+/g, ' ').slice(0, LONGEST_NAME);
  if (!tidy) return null;
  const all = loadLayouts(s);
  const same = all.find((l) => l.name!.toLowerCase() === tidy.toLowerCase());
  const saved: Layout = { ...withoutDetails(layout), id: same?.id ?? newId(), name: tidy, savedAt: now };
  const next = [saved, ...all.filter((l) => l !== same)].slice(0, MOST_LAYOUTS);
  return write(next, s) ? saved : null;
}

export function renameLayout(id: string, name: string, s = storage()): void {
  const tidy = name.trim().replace(/\s+/g, ' ').slice(0, LONGEST_NAME);
  if (tidy) write(loadLayouts(s).map((l) => (l.id === id ? { ...l, name: tidy } : l)), s);
}

export function deleteLayout(id: string, s = storage()): void {
  write(loadLayouts(s).filter((l) => l.id !== id), s);
}
