import { describe, expect, it } from 'vitest';
import { learnFrom } from '../../src/layouts/learn';
import { bestMatch } from '../../src/layouts/match';
import { deleteLayout, loadLayouts, renameLayout, saveLayout } from '../../src/layouts/store';
import type { Example, PageWords } from '../../src/layouts/types';
import type { NormalizedRect } from '../../src/types/redaction';

/** A square page of words given as [text, x, y]; each letter is 0.01 wide. */
type Item = [text: string, x: number, y: number];
const H = 0.02;
function pageOf(items: Item[]): PageWords {
  const words = items.flatMap(([text, x, y], line) => {
    let at = x;
    return text.split(' ').map((t) => {
      const rect = { x: at - 0.002, y, width: t.length * 0.01 + 0.004, height: H };
      at += t.length * 0.01 + 0.005;
      return { text: t, rect, line };
    });
  });
  return { aspect: 1, rotation: 0, words };
}
const boxFor = (text: string, x: number, y: number): NormalizedRect => ({ x: x - 0.003, y: y - 0.001, width: text.length * 0.01 + 0.006, height: H + 0.002 });

const slip = (name: string, pan: string, opts: { shift?: number; boss?: string } = {}): Item[] => {
  const s = opts.shift ?? 0;
  return [
    ['Acme Widgets Payslip', 0.1, 0.05],
    ['Employee Name', 0.1, 0.2 + s],
    [name, 0.4, 0.2 + s],
    ['PAN', 0.1, 0.25 + s],
    [pan, 0.4, 0.25 + s],
    ['Approved by', 0.1, 0.3 + s],
    [opts.boss ?? 'Zorvath', 0.4, 0.3 + s],
    ['Net Pay', 0.1, 0.35 + s],
    ['54,210', 0.4, 0.35 + s],
    ['Bank Branch Office Code', 0.1, 0.4 + s],
  ];
};
const teach = (id: string, items: Item[], hide: string[], extra: Partial<Example> = {}): Example => ({
  id,
  pages: [pageOf(items)],
  boxes: items.filter(([t]) => hide.includes(t)).map(([t, x, y]) => ({ page: 0, rect: boxFor(t, x, y) })),
  found: [],
  ...extra,
});
const texts = (m: ReturnType<typeof bestMatch>) => m?.placed.map((p) => p.text) ?? [];

describe('learning a layout', () => {
  it('suggests the same fields in the next file, for whoever is on it', () => {
    const learned = learnFrom([], [teach('a', slip('Meera Joshi', 'ABCPJ1234Q'), ['Meera Joshi', 'ABCPJ1234Q'])]);
    const m = bestMatch(learned, [pageOf(slip('Venkata Satyanarayana Iyengar', 'BCDPI2345R', { shift: 0.05 }))]);
    expect(texts(m)).toEqual(['Venkata Satyanarayana Iyengar', 'BCDPI2345R']);
    expect(m!.placed.every((p) => p.sure)).toBe(true);
  });

  it('says so when a label is missing, instead of guessing silently', () => {
    const learned = learnFrom([], [teach('a', slip('Meera Joshi', 'ABCPJ1234Q'), ['Meera Joshi', 'ABCPJ1234Q'])]);
    const noPan = slip('Li Wu', 'X').filter(([t]) => t !== 'PAN');
    const m = bestMatch(learned, [pageOf(noPan)]);
    expect(m!.placed.filter((p) => !p.sure)).toHaveLength(1);
  });

  it('suggests nothing for an empty field', () => {
    const learned = learnFrom([], [teach('a', slip('Meera Joshi', 'ABCPJ1234Q'), ['Meera Joshi', 'ABCPJ1234Q'])]);
    const m = bestMatch(learned, [pageOf(slip('Li Wu', 'X').filter(([t]) => t !== 'X'))]);
    expect(texts(m)).toEqual(['Li Wu']);
  });

  it('leaves a different document alone', () => {
    const learned = learnFrom([], [teach('a', slip('Meera Joshi', 'ABCPJ1234Q'), ['Meera Joshi'])]);
    const other = pageOf([['Dear customer your electricity bill', 0.1, 0.1], ['Meter reading', 0.1, 0.3], ['Units used this month', 0.1, 0.5]]);
    expect(bestMatch(learned, [other])).toBeNull();
  });

  it('adds a box the person added, and drops a spot turned down twice in a row', () => {
    const a = teach('a', slip('Meera Joshi', 'ABCPJ1234Q'), ['Meera Joshi', 'ABCPJ1234Q']);
    const b = teach('b', slip('Li Wu', 'CDEPW3456S'), ['Li Wu', '54,210']);
    const c = teach('c', slip('Asha K', 'FGHPK6789V'), ['Asha K', '54,210']);
    const next = [pageOf(slip('Tara Rao', 'GHIPM7890W'))];
    expect(texts(bestMatch(learnFrom([], [a, b]), next)).sort()).toEqual(['54,210', 'GHIPM7890W', 'Tara Rao']);
    expect(texts(bestMatch(learnFrom([], [a, b, c]), next)).sort()).toEqual(['54,210', 'Tara Rao']);
  });

  it('keeps two kinds of document apart', () => {
    const bill: Item[] = [['Electricity Bill', 0.3, 0.1], ['Consumer', 0.5, 0.3], ['Meera Joshi', 0.7, 0.3], ['Meter reading units', 0.5, 0.5], ['Due date', 0.5, 0.6]];
    const learned = learnFrom([], [teach('a', slip('Meera Joshi', 'ABCPJ1234Q'), ['Meera Joshi']), teach('b', bill, ['Meera Joshi'])]);
    expect(learned).toHaveLength(2);
  });

  it('counts a kind of detail only when every one was redacted', () => {
    const items = slip('Meera Joshi', 'ABCPJ1234Q', { boss: 'Ravi Rao' });
    const at = (t: string) => { const i = items.find(([x]) => x === t)!; return [boxFor(...i)]; };
    const found = [
      { page: 0, category: 'name', rects: at('Meera Joshi'), redacted: true },
      { page: 0, category: 'name', rects: at('Ravi Rao'), redacted: false },
      { page: 0, category: 'pan', rects: at('ABCPJ1234Q'), redacted: true },
    ];
    expect(learnFrom([], [teach('a', items, ['Meera Joshi', 'ABCPJ1234Q'], { found })])[0].kinds).toEqual(['pan']);
  });
});

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe('saving a layout', () => {
  const a = teach('secret-file-name.pdf', slip('Meera Joshi', 'ABCPJ1234Q'), ['Meera Joshi', 'ABCPJ1234Q']);
  const b = teach('b', slip('Li Wu', 'CDEPW3456S', { boss: 'Zorvath' }), ['Li Wu', 'CDEPW3456S']);

  it('never stores what was under a box, the file name, numbers, or an unboxed word that could be a name', () => {
    const s = fakeStorage();
    saveLayout('Acme payslip', learnFrom([], [a])[0], 1, s);
    const raw = s.getItem('redacty:layouts')!.toLowerCase();
    for (const secret of ['meera', 'joshi', 'abcpj1234q', 'secret-file', '54,210', 'zorvath', 'widgets']) expect(raw).not.toContain(secret);
    expect(raw).toContain('employee name');
  });

  it('keeps a word seen in two files only if it is an everyday one', () => {
    const s = fakeStorage();
    const ravi = [slip('Meera Joshi', 'ABCPJ1234Q', { boss: 'Ravi' }), slip('Li Wu', 'CDEPW3456S', { boss: 'Ravi' })];
    saveLayout('Acme', learnFrom([], [teach('a', ravi[0], ['Meera Joshi']), teach('b', ravi[1], ['Li Wu'])])[0], 1, s);
    const raw = s.getItem('redacty:layouts')!;
    expect(raw).not.toContain('ravi');
    expect(raw).not.toContain('widgets');
  });

  it('leaves out an employer, a town and names that are in every file, in English and Hindi', () => {
    const s = fakeStorage();
    const month = (day: string): Item[] => [
      ['Zyntrixa Payslip', 0.1, 0.05],
      ['Please keep this with your records', 0.1, 0.1],
      ['Employee Name', 0.1, 0.2],
      ['Meera Joshi', 0.4, 0.2],
      ['Branch', 0.1, 0.25],
      ['Nagpur', 0.4, 0.25],
      ['Approved by', 0.1, 0.3],
      ['Zorvath', 0.4, 0.3],
      ['पिता का नाम', 0.1, 0.35],
      ['रमेश गहलोत', 0.4, 0.35],
      ['Pay date', 0.1, 0.4],
      [day, 0.4, 0.4],
    ];
    const [layout] = learnFrom([], [teach('a', month('31/01/2026'), ['Meera Joshi']), teach('b', month('28/02/2026'), ['Meera Joshi'])]);
    expect(layout.files).toBe(2);
    saveLayout('Mine', layout, 1, s);
    const kept = new Set(loadLayouts(s)[0].pages[0].marks.map((m) => m.t));
    const raw = s.getItem('redacty:layouts')!.toLowerCase();
    for (const secret of ['zyntrixa', 'nagpur', 'zorvath', 'meera', 'joshi', 'रमेश', 'गहलोत']) expect(raw, secret).not.toContain(secret);
    // What says which form it is stays: form words in both languages, and everyday words.
    for (const word of ['payslip', 'employee', 'branch', 'keep', 'पित', 'नाम']) expect(kept, word).toContain(word);
  });

  it('still works once saved and loaded', () => {
    const s = fakeStorage();
    saveLayout('Acme payslip', learnFrom([], [a, b])[0], 1, s);
    const m = bestMatch(loadLayouts(s), [pageOf(slip('Tara Rao', 'GHIPM7890W', { shift: 0.03 }))]);
    expect(m!.layout.name).toBe('Acme payslip');
    expect(texts(m)).toEqual(['Tara Rao', 'GHIPM7890W']);
  });

  it('renames, replaces the same name, deletes, and ignores damaged storage', () => {
    const s = fakeStorage();
    const l = learnFrom([], [a])[0];
    saveLayout('Acme', l, 1, s);
    saveLayout('acme', l, 2, s);
    expect(loadLayouts(s)).toHaveLength(1);
    renameLayout(loadLayouts(s)[0].id, 'Beta', s);
    expect(loadLayouts(s)[0].name).toBe('Beta');
    deleteLayout(loadLayouts(s)[0].id, s);
    expect(s.length).toBe(0);
    s.setItem('redacty:layouts', '[{"id":1},null,"x"]');
    expect(loadLayouts(s)).toEqual([]);
    s.setItem('redacty:layouts', '{oops');
    expect(loadLayouts(s)).toEqual([]);
    expect(saveLayout('   ', l, 1, s)).toBeNull();
  });
});
