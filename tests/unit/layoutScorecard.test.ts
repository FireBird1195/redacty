/**
 * How well do Saved Layouts carry over? Twenty made-up payslips in three
 * layouts: redact ONE file of each, then see what is suggested in the rest.
 *
 * The bar (agreed with the plan): at least 95% of private values fully
 * covered by a suggestion, and every miss flagged, never silent.
 *
 * Automatic detection is left out on purpose: this measures the layouts alone.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { openPdf } from '../../src/pdf/load';
import { extractPageText } from '../../src/pdf/text';
import { pageWords } from '../../src/geometry/textSelect';
import { learnFrom } from '../../src/layouts/learn';
import { bestMatch, matchLayout } from '../../src/layouts/match';
import type { Example, Layout, PageWords, Placed } from '../../src/layouts/types';
import type { NormalizedRect } from '../../src/types/redaction';
import { makePayslips, type Drawn, type Payslip } from '../scorecard/payslips';

interface File extends Payslip {
  pages: PageWords[];
}

const norm = (d: Drawn, f: Payslip): NormalizedRect => ({
  x: d.left / f.width,
  y: 1 - d.top / f.height,
  width: (d.right - d.left) / f.width,
  height: (d.top - d.bottom) / f.height,
});

/** Redacted the way a person does it: a box dragged a little outside the value. */
const boxAround = (d: Drawn, f: Payslip, slack = 2): NormalizedRect =>
  norm({ ...d, left: d.left - slack, right: d.right + slack, bottom: d.bottom - slack, top: d.top + slack }, f);

const example = (f: File): Example => ({ id: f.name, pages: f.pages, boxes: f.secret.map((d) => ({ page: 0, rect: boxAround(d, f) })), found: [] });

/** Every bit of the value is under a black box (checked in thin slices). */
function covered(d: Drawn, f: Payslip, placed: Placed[]): boolean {
  const v = norm(d, f);
  const rects = placed.flatMap((p) => p.rects);
  for (let i = 0; i <= 40; i++) {
    const x = v.x + (v.width * i) / 40;
    for (const y of [v.y, v.y + v.height]) {
      if (!rects.some((r) => x >= r.x - 1e-6 && x <= r.x + r.width + 1e-6 && y >= r.y - 1e-6 && y <= r.y + r.height + 1e-6)) return false;
    }
  }
  return true;
}

const touches = (d: Drawn, f: Payslip, placed: Placed[]) => {
  const v = norm(d, f);
  return placed.some((p) => p.rects.some((r) => Math.min(r.x + r.width, v.x + v.width) - Math.max(r.x, v.x) > 0.25 * v.width && Math.min(r.y + r.height, v.y + v.height) - Math.max(r.y, v.y) > 0.5 * v.height));
};

let files: File[] = [];
beforeAll(async () => {
  for (const p of await makePayslips()) {
    const doc = await openPdf(p.bytes.slice(), { fileName: p.name });
    const { runs, view } = await extractPageText(doc.proxy, 0);
    files.push({ ...p, pages: [{ aspect: p.width / p.height, rotation: 0, words: pageWords(runs, view) }] });
    await doc.close();
  }
});

/** The same words as a scanner and the image reader would give them: moved, shrunk, jittered, now and then misread. */
function scanned(f: File, seed: number): File {
  let s = seed * 7919 + 17;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const k = 0.985 + rnd() * 0.02;
  const ox = rnd() * 0.012;
  const oy = rnd() * 0.012;
  const place = (r: NormalizedRect): NormalizedRect => ({ x: r.x * k + ox, y: r.y * k + oy, width: r.width * k, height: r.height * k });
  const words = f.pages[0].words.map((w) => {
    const r = place(w.rect);
    const text = rnd() < 0.04 && w.text.length > 4 ? w.text.slice(0, 2) + 'l' + w.text.slice(3) : w.text;
    return { ...w, text, rect: { ...r, y: r.y + (rnd() - 0.5) * 0.002, x: r.x + (rnd() - 0.5) * 0.002 } };
  });
  const move = (d: Drawn): Drawn => ({
    ...d,
    left: (d.left * k + ox * f.width),
    right: (d.right * k + ox * f.width),
    top: f.height - ((f.height - d.top) * k + oy * f.height),
    bottom: f.height - ((f.height - d.bottom) * k + oy * f.height),
  });
  return { ...f, pages: [{ ...f.pages[0], words }], secret: f.secret.map(move), open: f.open.map(move) };
}

function score(teachers: number, of = (layout: string) => files.filter((f) => f.layout === layout)) {
  let values = 0;
  let full = 0;
  let sure = 0;
  let openHit = 0;
  const silent: string[] = [];
  const over: string[] = [];
  const missed: string[] = [];
  for (const layout of ['columns', 'table', 'letter']) {
    const group = of(layout);
    for (let first = 0; first < group.length; first++) {
      const taught = Array.from({ length: teachers }, (_, k) => group[(first + k) % group.length]);
      const learned = learnFrom([], taught.map(example));
      for (const f of group) {
        if (taught.includes(f)) continue;
        const m = bestMatch(learned, f.pages);
        const placed = m?.placed ?? [];
        const known = new Set(taught.flatMap((t) => t.secret.map((d) => d.field)));
        for (const d of f.secret) {
          if (!known.has(d.field)) continue; // never shown this field, so nothing was learned
          values++;
          if (covered(d, f, placed)) {
            full++;
            if (covered(d, f, placed.filter((p) => p.sure))) sure++;
            continue;
          }
          const tag = `${taught.map((t) => t.name).join('+')} -> ${f.name} ${d.field} "${d.text}"`;
          missed.push(tag);
          if (!placed.some((p) => !p.sure)) silent.push(tag);
        }
        for (const o of f.open) if (touches(o, f, placed.filter((p) => p.sure))) { openHit++; over.push(`${taught[0].name} -> ${f.name} "${o.text}" by ${placed.filter((p) => touches(o, f, [p])).map((p) => p.spotId + ":" + p.text).join("; ")}`); }
      }
    }
  }
  return { values, full, sure, openHit, silent, over, missed };
}

describe('Saved Layouts on made-up payslips', () => {
  it('covers at least 95% of values after ONE finished file, and never misses silently', () => {
    const r = score(1);
    console.log(`one file:  ${r.full}/${r.values} covered (${((100 * r.full) / r.values).toFixed(1)}%), ${r.sure} of them sure, ${r.missed.length} missed (${r.silent.length} silently), ${r.openHit} ordinary words covered`);
    if (process.env.LAYOUT_DEBUG) console.log([...r.missed.slice(0, 30), '--over', ...r.over.slice(0, 30)].join('\n'));
    expect(r.full / r.values).toBeGreaterThanOrEqual(0.95);
    expect(r.silent).toEqual([]);
  });

  it('does at least as well after two', () => {
    const r = score(2);
    console.log(`two files: ${r.full}/${r.values} covered (${((100 * r.full) / r.values).toFixed(1)}%), ${r.sure} of them sure, ${r.missed.length} missed (${r.silent.length} silently), ${r.openHit} ordinary words covered`);
    if (process.env.LAYOUT_DEBUG) console.log([...r.missed.slice(0, 30), '--over', ...r.over.slice(0, 30)].join('\n'));
    expect(r.full / r.values).toBeGreaterThanOrEqual(0.95);
    expect(r.silent).toEqual([]);
  });

  it('still works on scans, where words are moved about and sometimes misread', () => {
    const scans = files.map(scanned);
    const r = score(1, (layout) => scans.filter((f) => f.layout === layout));
    console.log(`scans:     ${r.full}/${r.values} covered (${((100 * r.full) / r.values).toFixed(1)}%), ${r.sure} of them sure, ${r.missed.length} missed (${r.silent.length} silently), ${r.openHit} ordinary words covered`);
    if (process.env.LAYOUT_DEBUG) console.log([...r.missed.slice(0, 30), '--over', ...r.over.slice(0, 30)].join('\n'));
    expect(r.full / r.values).toBeGreaterThanOrEqual(0.95);
    expect(r.silent).toEqual([]);
  });

  it('tells the three layouts apart', () => {
    const scores: Record<string, number[]> = { same: [], other: [] };
    for (const t of files) {
      const [layout] = learnFrom([], [example(t)]) as [Layout];
      for (const f of files) if (f !== t) scores[f.layout === t.layout ? 'same' : 'other'].push(matchLayout(layout, f.pages)?.score ?? 0);
    }
    console.log(`same layout: lowest ${Math.min(...scores.same).toFixed(2)}; another layout: highest ${Math.max(...scores.other).toFixed(2)}`);
    expect(Math.min(...scores.same)).toBeGreaterThan(Math.max(...scores.other) + 0.2);
  });
});
