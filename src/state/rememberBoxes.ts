import type { PageEdit } from './redactionReducer';
import type { RedactionRect } from '../types/redaction';

/**
 * "Remember my boxes": opt-in, this device only.
 *
 * What is stored: box positions (numbers), page turns/removals, a SHA-256
 * fingerprint of the file so we know when the same file is opened again, and
 * the date. What is NEVER stored: the PDF, its text, file name, or what the
 * boxes cover. Entries expire after 7 days, and "Forget" deletes them all.
 */
export const REMEMBER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const SETTING_KEY = 'redacty:remember';
const PREFIX = 'redacty:boxes:';

export interface SavedWork {
  savedAt: number;
  pageCount: number;
  boxes: RedactionRect[];
  pages: Record<number, PageEdit>;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // blocked by the browser (private mode, policy)
  }
}

export function rememberEnabled(s = storage()): boolean {
  return s?.getItem(SETTING_KEY) === '1';
}

export function setRememberEnabled(on: boolean, s = storage()) {
  if (!s) return;
  if (on) s.setItem(SETTING_KEY, '1');
  else {
    s.removeItem(SETTING_KEY);
    forgetAll(s);
  }
}

/** Deletes expired entries; call on start-up. */
export function purgeExpired(now = Date.now(), s = storage()) {
  if (!s) return;
  for (const key of keys(s)) {
    const saved = parse(s.getItem(key));
    if (!saved || now - saved.savedAt > REMEMBER_DAYS * DAY_MS) s.removeItem(key);
  }
}

export function loadWork(fingerprint: string, pageCount: number, now = Date.now(), s = storage()): SavedWork | null {
  if (!s) return null;
  const saved = parse(s.getItem(PREFIX + fingerprint));
  if (!saved || saved.pageCount !== pageCount || now - saved.savedAt > REMEMBER_DAYS * DAY_MS) return null;
  return saved;
}

export function saveWork(fingerprint: string, work: Omit<SavedWork, 'savedAt'>, now = Date.now(), s = storage()) {
  if (!s) return;
  const key = PREFIX + fingerprint;
  if (work.boxes.length === 0 && Object.keys(work.pages).length === 0) {
    s.removeItem(key);
    return;
  }
  // Keep only what's needed: ids, page, position, source. No matched text.
  const boxes = work.boxes.map(({ id, page, rect, source, detectionId }) => ({ id, page, rect, source, detectionId }));
  try {
    s.setItem(key, JSON.stringify({ savedAt: now, pageCount: work.pageCount, boxes, pages: work.pages }));
  } catch {
    /* storage full: remembering is best-effort */
  }
}

export function forgetAll(s = storage()) {
  if (!s) return;
  for (const key of keys(s)) s.removeItem(key);
}

function keys(s: Storage): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(PREFIX)) out.push(k);
  }
  return out;
}

function parse(raw: string | null): SavedWork | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as SavedWork;
    return typeof v.savedAt === 'number' && Array.isArray(v.boxes) ? v : null;
  } catch {
    return null;
  }
}
