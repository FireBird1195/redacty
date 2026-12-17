/**
 * Smart-redact scorecard: recall and precision for the eight kinds of detail
 * iLovePDF's "Smart redact" lists (person names, company names, SSNs and ID
 * numbers, dates of birth, addresses, phones and emails, account and policy
 * numbers, medical record numbers), over made-up US, UK and Indian documents
 * (tests/scorecard/smartCorpus.ts).
 *
 * Reported separately for the "dev" documents (rules were tuned on them),
 * the "heldout" ones (looked at once for bugs) and the "blind" ones (written
 * after tuning and scored once), so the blind number is the honest one. Saved in tests/scorecard/smart-baseline.json; the test fails if
 * any number drops.
 *
 *   npm run score:smart                       print the scorecard
 *   UPDATE_SCORECARD=1 npm run score:smart    save new numbers after an improvement
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { SMART_KIND_LABELS, smartCorpus, type SmartDoc, type SmartKind } from '../scorecard/smartCorpus';

const BASELINE = new URL('../scorecard/smart-baseline.json', import.meta.url);

interface SetScore {
  recall: number;
  precision: number;
  planted: number;
  suggestions: number;
  recallByKind: Record<string, number>;
  missed: string[];
  falseAlarms: string[];
}

const round = (x: number) => Math.round(x * 10000) / 10000;

function score(docs: SmartDoc[]): SetScore {
  let planted = 0;
  let covered = 0;
  let suggestions = 0;
  let correct = 0;
  const missed: string[] = [];
  const falseAlarms: string[] = [];
  const byKind = new Map<SmartKind, { n: number; hit: number }>();
  for (const doc of docs) {
    const found = findMatches(doc.text);
    for (const p of doc.planted) {
      planted++;
      const k = byKind.get(p.kind) ?? { n: 0, hit: 0 };
      k.n++;
      // Covered: every letter and digit is inside some suggestion. Punctuation
      // isn't private: "Inc." boxed without its full stop still hides the name.
      let ok = true;
      for (let i = p.start; i < p.end; i++) if (/[\p{L}\p{N}]/u.test(doc.text[i]) && !found.some((f) => f.start <= i && i < f.end)) ok = false;
      if (ok) {
        covered++;
        k.hit++;
      } else missed.push(`${doc.id} ${p.kind}: ${doc.text.slice(p.start, p.end).replace(/\n/g, '⏎')}`);
      byKind.set(p.kind, k);
    }
    for (const f of found) {
      suggestions++;
      if (doc.planted.some((p) => f.start < p.end && p.start < f.end)) correct++;
      else falseAlarms.push(`${doc.id} ${f.rule.category}: ${f.text.replace(/\n/g, '⏎')}`);
    }
  }
  const order = Object.keys(SMART_KIND_LABELS) as SmartKind[];
  return {
    recall: round(covered / planted),
    precision: round(correct / Math.max(1, suggestions)),
    planted,
    suggestions,
    recallByKind: Object.fromEntries(order.filter((k) => byKind.has(k)).map((k) => [k, round(byKind.get(k)!.hit / byKind.get(k)!.n)])),
    missed,
    falseAlarms,
  };
}

function report(name: string, s: SetScore): string {
  return [
    `${name}: ${s.planted} planted details, ${s.suggestions} suggestions`,
    `  recall ${(s.recall * 100).toFixed(1)}%   precision ${(s.precision * 100).toFixed(1)}%`,
    ...Object.entries(s.recallByKind).map(([k, v]) => `  ${SMART_KIND_LABELS[k as SmartKind].padEnd(26)} ${(v * 100).toFixed(0)}%`),
    ...s.missed.slice(0, Number(process.env.SHOW ?? 25)).map((m) => `  missed: ${m}`),
    ...s.falseAlarms.slice(0, Number(process.env.SHOW ?? 25)).map((m) => `  false alarm: ${m}`),
  ].join('\n');
}

describe('smart-redact scorecard', () => {
  it('does not get worse', () => {
    const docs = smartCorpus();
    const dev = score(docs.filter((d) => d.set === 'dev'));
    const heldout = score(docs.filter((d) => d.set === 'heldout'));
    const blind = score(docs.filter((d) => d.set === 'blind'));
    console.log(`${report('Dev set', dev)}\n\n${report('Held-out set', heldout)}\n\n${report('Blind set', blind)}`);
    const pick = ({ recall, precision, recallByKind }: SetScore) => ({ recall, precision, recallByKind });
    if (process.env.UPDATE_SCORECARD || !existsSync(BASELINE)) {
      writeFileSync(BASELINE, JSON.stringify({ dev: pick(dev), heldout: pick(heldout), blind: pick(blind) }, null, 2) + '\n');
      return;
    }
    const base = JSON.parse(readFileSync(BASELINE, 'utf8')) as Record<'dev' | 'heldout' | 'blind', ReturnType<typeof pick> | undefined>;
    for (const [name, now] of [['dev', dev], ['heldout', heldout], ['blind', blind]] as const) {
      const b = base[name];
      if (!b) continue;
      expect(now.recall, `${name} recall dropped`).toBeGreaterThanOrEqual(b.recall);
      expect(now.precision, `${name} precision dropped`).toBeGreaterThanOrEqual(b.precision);
      for (const [k, v] of Object.entries(b.recallByKind)) expect(now.recallByKind[k] ?? 0, `${name} recall for ${k} dropped`).toBeGreaterThanOrEqual(v);
    }
  });
});
