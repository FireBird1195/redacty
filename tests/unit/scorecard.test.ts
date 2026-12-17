/**
 * Detection scorecard: recall and precision over a made-up set of Indian
 * documents (tests/scorecard/corpus.ts). The numbers are saved in
 * tests/scorecard/baseline.json, and this test fails if any of them drops,
 * so a change can't quietly make detection worse.
 *
 * Recall: how many planted details are fully covered by suggestions (every letter and digit).
 * Precision: how many suggestions cover something that was planted (the rest are false alarms).
 *
 * After a change that improves things, save the new numbers:
 *   UPDATE_SCORECARD=1 npx vitest run tests/unit/scorecard.test.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { corpus, type Kind } from '../scorecard/corpus';

const BASELINE = new URL('../scorecard/baseline.json', import.meta.url);

interface Score {
  recall: number;
  precision: number;
  planted: number;
  suggestions: number;
  falseAlarms: string[];
  missed: string[];
  recallByKind: Record<string, number>;
  recallByDoc: Record<string, number>;
}

function score(): Score {
  let planted = 0;
  let covered = 0;
  let suggestions = 0;
  let correct = 0;
  const falseAlarms: string[] = [];
  const missed: string[] = [];
  const byKind = new Map<Kind, { n: number; hit: number }>();
  const byDoc = new Map<string, { n: number; hit: number }>();
  for (const doc of corpus()) {
    const found = findMatches(doc.text);
    for (const p of doc.planted) {
      planted++;
      const k = byKind.get(p.kind) ?? { n: 0, hit: 0 };
      k.n++;
      const type = doc.id.replace(/-\d+$/, '');
      const d = byDoc.get(type) ?? { n: 0, hit: 0 };
      d.n++;
      byDoc.set(type, d);
      // Covered means every character is inside some suggestion.
      let ok = true;
      // Letters and digits only: "Ltd." boxed without its full stop still hides the name.
      for (let i = p.start; i < p.end; i++) if (/[\p{L}\p{N}]/u.test(doc.text[i]) && !found.some((f) => f.start <= i && i < f.end)) ok = false;
      if (ok) {
        covered++;
        k.hit++;
        d.hit++;
      } else missed.push(`${doc.id} ${p.kind}: ${doc.text.slice(p.start, p.end)}`);
      byKind.set(p.kind, k);
    }
    for (const f of found) {
      suggestions++;
      if (doc.planted.some((p) => f.start < p.end && p.start < f.end)) correct++;
      else falseAlarms.push(`${doc.id} ${f.rule.category}: ${f.text}`);
    }
  }
  const round = (x: number) => Math.round(x * 10000) / 10000;
  return {
    recall: round(covered / planted),
    precision: round(correct / suggestions),
    planted,
    suggestions,
    falseAlarms,
    missed,
    recallByKind: Object.fromEntries([...byKind].sort().map(([k, v]) => [k, round(v.hit / v.n)])),
    recallByDoc: Object.fromEntries([...byDoc].sort().map(([k, v]) => [k, round(v.hit / v.n)])),
  };
}

describe('detection scorecard', () => {
  it('does not get worse', () => {
    const now = score();
    console.log(
      [
        `Scorecard: ${now.planted} planted details, ${now.suggestions} suggestions`,
        `  recall ${(now.recall * 100).toFixed(1)}%   precision ${(now.precision * 100).toFixed(1)}%`,
        ...Object.entries(now.recallByKind).map(([k, v]) => `  ${k.padEnd(16)} ${(v * 100).toFixed(0)}%`),
        '  by document:',
        ...Object.entries(now.recallByDoc).map(([k, v]) => `  ${k.padEnd(16)} ${(v * 100).toFixed(0)}%`),
        ...now.missed.slice(0, 30).map((m) => `  missed: ${m}`),
        ...now.falseAlarms.slice(0, 30).map((m) => `  false alarm: ${m}`),
      ].join('\n'),
    );
    if (process.env.UPDATE_SCORECARD) {
      const { recall, precision, recallByKind, recallByDoc } = now;
      writeFileSync(BASELINE, JSON.stringify({ recall, precision, recallByKind, recallByDoc }, null, 2) + '\n');
      return;
    }
    const base = JSON.parse(readFileSync(BASELINE, 'utf8')) as Pick<Score, 'recall' | 'precision' | 'recallByKind' | 'recallByDoc'>;
    expect(now.recall, 'overall recall dropped').toBeGreaterThanOrEqual(base.recall);
    expect(now.precision, 'precision dropped (more false alarms)').toBeGreaterThanOrEqual(base.precision);
    for (const [k, v] of Object.entries(base.recallByKind)) expect(now.recallByKind[k] ?? 0, `recall for ${k} dropped`).toBeGreaterThanOrEqual(v);
    for (const [k, v] of Object.entries(base.recallByDoc ?? {})) expect(now.recallByDoc[k] ?? 0, `recall on ${k} documents dropped`).toBeGreaterThanOrEqual(v);
  });
});
