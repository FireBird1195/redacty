/**
 * Runs the rules over a page's text and turns each match into a box.
 * PDF text comes in pieces with positions; this maps the matched characters
 * back to those pieces and pads the box so it covers the whole value.
 */
import { clampRect, pdfRectToNormalized } from '../geometry/coords';
import type { TextRun } from '../pdf/text';
import type { DetectionCandidate } from '../types/detection';
import type { NormalizedRect } from '../types/redaction';
import { buildPageText, type CharSource } from './normalize';
import { findNameMentions, type KnownName } from './nameMentions';
import { letGoOfPage } from './perPage';
import { RULES } from './rules';
import { conservativeCharSpan } from './charWidths';

/**
 * Extra margin around each match, as a fraction of font size. Covering a
 * little too much is safe; covering too little leaves part of a digit visible.
 * Horizontal margin is larger because letter positions inside a text piece
 * are estimated (see charWidths.ts).
 */
const PAD_X = 0.3;
const PAD_Y = 0.1;

interface RawMatch {
  start: number;
  end: number;
  text: string;
  rule: (typeof RULES)[number];
  validation: DetectionCandidate['validation'];
}

/**
 * Words a form shows when a field is empty ("Nominee: NOT REGISTERED").
 * They name nothing about the person, so they are never suggested.
 */
const EMPTY_FIELD = /^(?:not\s+(?:registered|available|applicable|provided|updated|linked|specified|given|mentioned|opted)|n\.?\s*a\.?|n\/a|nil|none|null|unknown|pending|-+)$/i;

export function isEmptyFieldWord(value: string): boolean {
  return EMPTY_FIELD.test(value.replace(/\s+/g, ' ').trim());
}

/** Runs every rule over the page text; resolves overlaps by rule priority. */
export function findMatches(text: string, opts: { ocr?: boolean } = {}): RawMatch[] {
  try {
    return settleOverlaps(runRules(text, opts));
  } finally {
    letGoOfPage();
  }
}

function runRules(text: string, opts: { ocr?: boolean }): RawMatch[] {
  const all: RawMatch[] = [];
  for (const rule of RULES) {
    if (rule.ocrOnly && !opts.ocr) continue;
    const hits: [number, number][] = rule.find
      ? rule.find(text).map((h) => [h.start, h.end])
      : // Context rules match "label + value" but only the value is sensitive.
        [...text.matchAll(rule.pattern)].map((m) => (rule.group ? m.indices![rule.group]! : [m.index, m.index + m[0].length]));
    for (const [start, rawEnd] of hits) {
      // Sentence punctuation after a value ("… ASHA TESTUSER.") isn't part of it.
      let end = rawEnd;
      while (end > start + 1 && '.,;:'.includes(text[end - 1])) end--;
      const value = text.slice(start, end);
      if (isEmptyFieldWord(value)) continue;
      const validation = rule.validate(value);
      if (validation) all.push({ start, end, text: value, rule, validation });
    }
  }
  return all;
}

function settleOverlaps(all: RawMatch[]): RawMatch[] {
  // A name or company inside an address ("8370 Thomas Mall, Kelseymouth",
  // "c/o Ward Ltd, 9386 Campbell Way") is part of the address: keep the
  // whole address instead of letting the name cut it short.
  const addresses = all.filter((m) => m.rule.category === 'address');
  // The same for a shorter address reading inside a longer one ("Address:
  // 123 Main Street, Anytown, USA" holds "123 Main Street, Anytown").
  // Only a labelled address takes in a shorter address: two unlabelled
  // readings ("411038" and a batch number "411001" below it) stay apart.
  const inAddress = (m: RawMatch) =>
    (m.rule.category === 'name' || m.rule.category === 'company' || m.rule.category === 'address') &&
    addresses.some((a) => a !== m && (m.rule.category !== 'address' || a.rule.group !== undefined) && a.start <= m.start && m.end <= a.end && a.end - a.start > m.end - m.start);
  for (let i = all.length - 1; i >= 0; i--) if (inAddress(all[i])) all.splice(i, 1);
  all.sort((a, b) => a.rule.priority - b.rule.priority || a.start - b.start);
  const kept: RawMatch[] = [];
  for (const m of all) {
    if (!kept.some((k) => m.start < k.end && k.start < m.end)) kept.push(m);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/**
 * Turns the characters of one match into boxes on the page.
 *
 * Characters from the same text piece become one box. Within a piece we
 * estimate letter positions from typical letter widths (PDF.js only gives the
 * width of the whole piece), then add a safety margin.
 */
export function matchToRects(
  sources: (CharSource | null)[],
  start: number,
  end: number,
  runs: TextRun[],
  view: [number, number, number, number],
): NormalizedRect[] {
  const byRun = new Map<number, { min: number; max: number }>();
  for (let i = start; i < end; i++) {
    const s = sources[i];
    if (!s) continue;
    const r = byRun.get(s.run);
    if (r) {
      r.min = Math.min(r.min, s.index);
      r.max = Math.max(r.max, s.index);
    } else byRun.set(s.run, { min: s.index, max: s.index });
  }
  const rects: NormalizedRect[] = [];
  for (const [runIndex, { min, max }] of byRun) {
    const run = runs[runIndex];
    const w = run.box.right - run.box.left;
    const span = conservativeCharSpan(run.str, min, max);
    const left = run.box.left + w * span.from - PAD_X * run.size;
    const right = run.box.left + w * span.to + PAD_X * run.size;
    const pdf = { left, right, bottom: run.box.bottom - PAD_Y * run.size, top: run.box.top + PAD_Y * run.size };
    rects.push(clampRect(pdfRectToNormalized(pdf, view)));
  }
  return mergeSameLine(rects);
}

/** Merges boxes that sit side by side on one line into a single box. */
function mergeSameLine(rects: NormalizedRect[]): NormalizedRect[] {
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: NormalizedRect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const overlapY = last && Math.min(last.y + last.height, r.y + r.height) - Math.max(last.y, r.y);
    if (last && overlapY > 0.5 * Math.min(last.height, r.height)) {
      const x1 = Math.min(last.x, r.x);
      const y1 = Math.min(last.y, r.y);
      const x2 = Math.max(last.x + last.width, r.x + r.width);
      const y2 = Math.max(last.y + last.height, r.y + r.height);
      out[out.length - 1] = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
    } else out.push(r);
  }
  return out;
}

/** Weaker name checks: a word of such a name is not looked for on its own. */
const WEAK_NAME = /^(?:Capitals on a card|Looks like)/;

/** The names among some findings, to look for their other mentions. */
export function knownNames(found: { category: DetectionCandidate['category']; matchedText: string; evidence?: string }[]): KnownName[] {
  return found.filter((c) => c.category === 'name').map((c) => ({ text: c.matchedText, weak: WEAK_NAME.test(c.evidence ?? '') }));
}

/** Mentions of known people in this text that no finding covers yet ([start, end] pairs in `taken`). */
export function newMentions(text: string, names: KnownName[], taken: readonly (readonly [number, number])[]): { start: number; end: number }[] {
  return findNameMentions(text, names).filter((m) => !taken.some(([start, end]) => m.start < end && start < m.end));
}

export function detectOnPage(
  runs: TextRun[],
  view: [number, number, number, number],
  page: number,
  /** Ids are stable across scans (same file, same match), so "Scan again" keeps decisions. */
  idPrefix = 'text',
): DetectionCandidate[] {
  return readPage(runs, view, page, idPrefix).candidates;
}

export interface PageFindings {
  candidates: DetectionCandidate[];
  /** The page's text, and the part of it each finding covers. */
  text: string;
  taken: [number, number][];
}

/** Everything found on one page, with other mentions of the people named on it. */
export function readPage(runs: TextRun[], view: [number, number, number, number], page: number, idPrefix = 'text'): PageFindings {
  const { text, sources } = buildPageText(runs);
  // Text read from images gets extra rules that forgive look-alike characters.
  const ocr = runs.some((r) => r.isWord);
  let matches = findMatches(text, { ocr });
  // The same person in full, where only part of the name was found: "Prasad
  // Qureshi" grows to "Babulal Prasad Qureshi" when the Hindi line above has all of it.
  const names = knownNames(matches.map((m) => ({ category: m.rule.category, matchedText: m.text, evidence: m.rule.evidence })));
  const fuller = findNameMentions(text, names).filter((n) => {
    const inside = matches.filter((m) => m.start < n.end && n.start < m.end);
    return inside.length > 0 && inside.every((m) => m.rule.category === 'name' && n.start <= m.start && m.end <= n.end) && inside.some((m) => m.end - m.start < n.end - n.start);
  });
  matches = matches.filter((m) => !fuller.some((n) => m.start < n.end && n.start < m.end));
  const candidates: DetectionCandidate[] = matches.map((m) => ({
    id: `${idPrefix}-${page}-${m.start}-${m.end}`,
    page,
    category: m.rule.category,
    // A value wrapped onto the next line joins up ("ABCPT" + "1234Q"); the
    // lines of an address or a name keep a space between them.
    matchedText: m.rule.category === 'address' || m.rule.category === 'name' ? m.text.replace(/\s*\n\s*/g, ' ') : m.text.replace(/\n/g, ''),
    rects: matchToRects(sources, m.start, m.end, runs, view),
    validation: m.validation,
    ...(m.rule.evidence ? { evidence: m.rule.evidence } : {}),
  }));
  const taken = matches.map((m): [number, number] => [m.start, m.end]);
  const mentions = newMentions(text, names, taken);
  candidates.push(...mentions.map((m) => mentionCandidate(m, text, sources, runs, view, page, idPrefix)));
  taken.push(...mentions.map((m): [number, number] => [m.start, m.end]));
  return { candidates, text, taken };
}

/** Boxes for mentions of people who are named on other pages. */
export function mentionsOnPage(
  mentions: { start: number; end: number }[],
  runs: TextRun[],
  view: [number, number, number, number],
  page: number,
  idPrefix = 'text',
): DetectionCandidate[] {
  const { text, sources } = buildPageText(runs);
  return mentions.map((m) => mentionCandidate(m, text, sources, runs, view, page, idPrefix));
}

function mentionCandidate(
  m: { start: number; end: number },
  text: string,
  sources: (CharSource | null)[],
  runs: TextRun[],
  view: [number, number, number, number],
  page: number,
  idPrefix: string,
): DetectionCandidate {
  return {
    id: `${idPrefix}-${page}-${m.start}-${m.end}`,
    page,
    category: 'name',
    matchedText: text.slice(m.start, m.end).replace(/\s*\n\s*/g, ' '),
    rects: matchToRects(sources, m.start, m.end, runs, view),
    validation: 'format-only',
    evidence: 'A name found elsewhere in this file',
  };
}
