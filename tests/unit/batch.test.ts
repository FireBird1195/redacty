/**
 * Many files at once: opening, reading in the background, "Redact all files"
 * and its undo, saved layouts, and what a download would hold. Uses real
 * made-up payslips; only the parts that need a browser canvas are stood in for.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/batch/preview', () => ({ drawPreview: async () => ({ url: 'blob:preview', aspect: 0.7, rotation: 0, bytes: 8000 }) }));
vi.mock('../../src/detect/barcodes', () => ({ findBarcodesOnPage: vi.fn(async () => []) }));

import { findBarcodesOnPage } from '../../src/detect/barcodes';
import { Batch, isLocked, needsLook } from '../../src/batch/Batch';
import { combine, coveredShare } from '../../src/batch/combine';
import { estimateBytes, isBare, isStuck, isUnseen, MOST_SEPARATE, MOST_SEPARATE_BYTES, sizeLabel, usualPick, wayFor, writeToFolder } from '../../src/batch/downloads';
import { keptPages } from '../../src/batch/makeFile';
import type { BatchFile, SameSpots } from '../../src/batch/types';
import { outputNames } from '../../src/export/outputName';
import { AS_IT_IS, toPoints } from '../../src/export/pageSetup';
import { MAX_FILES } from '../../src/lib/limits';
import type { DetectionCandidate } from '../../src/types/detection';
import type { ExportQuality } from '../../src/types/export';
import type { NormalizedRect } from '../../src/types/redaction';
import { customSize, FRESH_PLAN, inUnit, moved, workOut, type ExportPlan } from '../../src/ui/files/exportPlan';
import { keyOf } from '../../src/ui/files/usePagePictures';
import { makePayslip, type Payslip } from '../scorecard/payslips';

const fixture = (name: string) => new File([readFileSync(`tests/fixtures/${name}`)], name);
let slips: Payslip[];
beforeAll(async () => {
  slips = await Promise.all([0, 1, 2, 3].map((n) => makePayslip('columns', n)));
});
const slip = (n: number) => new File([slips[n].bytes as BlobPart], slips[n].name);

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

let batch: Batch;
afterEach(() => {
  batch?.stop();
  vi.unstubAllGlobals();
});
const open = (...files: File[]) => {
  batch = new Batch(files);
  batch.start();
  return batch;
};
const settled = (check: () => boolean) => vi.waitFor(() => expect(check()).toBe(true), { timeout: 15_000, interval: 20 });
const allRead = () => settled(() => batch.get().files.every((f) => f.problem || f.reading.finished));
const boxes = (f: BatchFile) => f.redactions.present.boxes;
const at = (n: number) => batch.get().files[n];

/** Each private value is under the file's black boxes. */
const uncovered = (n: number, s = slips[n]) =>
  s.secret.filter((d) => {
    const r: NormalizedRect = { x: d.left / s.width, y: 1 - d.top / s.height, width: (d.right - d.left) / s.width, height: (d.top - d.bottom) / s.height };
    return coveredShare(r, boxes(at(n)).map((b) => b.rect)) < 0.98;
  });

describe('working on many files', () => {
  it('reads the others in the background and redacts nothing by itself', async () => {
    open(slip(0), slip(1), fixture('11-password-protected.pdf'), fixture('15-corrupt.pdf'));
    await allRead();
    expect(at(1).preview).toBeTruthy();
    expect(batch.pending(at(1)).length).toBeGreaterThan(0);
    expect(isLocked(at(2))).toBe(true);
    expect(at(3).problem).toBe('corrupt');
    expect(batch.get().files.flatMap(boxes)).toEqual([]);
  });

  it('redacts every file and takes it all back in one step', async () => {
    open(slip(0), slip(1), slip(2), fixture('02-multi-page.pdf'));
    await allRead();
    // The person's own box, before the bulk press: undo must not touch it.
    batch.edit(at(0).id, { type: 'add', rect: { id: 'mine', page: 0, rect: { x: 0.7, y: 0.9, width: 0.1, height: 0.02 }, source: 'manual' } });
    batch.redactAllFiles();
    for (const n of [1, 2]) {
      expect(at(n).bulk).toBe('done');
      // Everything hidden in the first file is hidden here too. Net pay wasn't, so it isn't.
      expect(uncovered(n).map((d) => d.field)).toEqual(['net']);
      expect(needsLook(batch, at(n))).toBe(false);
      expect(boxes(at(n)).length).toBeGreaterThan(3);
    }
    // Read, with nothing private in it.
    expect(at(3).bulk).toBe('done');
    expect(boxes(at(3))).toEqual([]);

    batch.undoAllFiles();
    expect(boxes(at(0)).map((b) => b.id)).toEqual(['mine']);
    expect([1, 2, 3].flatMap((n) => boxes(at(n)))).toEqual([]);
    expect(batch.get().files.every((f) => f.bulk === 'none')).toBe(true);
  });

  it('covers everything suggested in files that look nothing like each other', async () => {
    open(fixture('05-fake-pii.pdf'), fixture('06-split-identifiers.pdf'), fixture('21-investment-statement.pdf'), slip(0));
    await allRead();
    const found = batch.get().files.map((f) => batch.pending(f).length);
    for (const n of found) expect(n).toBeGreaterThan(0);
    // Ignoring one detail here says nothing about documents of another kind.
    const kept = batch.pending(at(0)).find((c) => c.category === 'pan')!;
    batch.reject(at(0).id, kept);
    batch.redactAllFiles();
    for (const f of batch.get().files) expect(batch.pending(f), f.name).toEqual([]);
    expect(boxes(at(0)).some((b) => b.detectionId === kept.id)).toBe(false);
    for (const n of [1, 2, 3]) expect(new Set(boxes(at(n)).map((b) => b.detectionId)).size).toBe(found[n]);
    batch.undoAllFiles();
    expect(batch.get().files.flatMap(boxes)).toEqual([]);
  });

  it('covers what turns up later in the open file, but not a box taken off since', async () => {
    const code = { id: 'code-0', page: 0, category: 'barcode', matchedText: 'x', rects: [{ x: 0.8, y: 0.8, width: 0.1, height: 0.1 }], validation: 'format-only' } as DetectionCandidate;
    // Held back until "Redact all files" has been pressed.
    let turnUp: (codes: DetectionCandidate[]) => void = () => {};
    vi.mocked(findBarcodesOnPage).mockImplementationOnce(() => new Promise((done) => (turnUp = done)));
    open(slip(0), slip(1));
    await settled(() => batch.pending(at(0)).length > 0 && vi.mocked(findBarcodesOnPage).mock.calls.length > 0);
    expect(at(0).reading.finished).toBe(false);
    const [first] = batch.pending(at(0));
    batch.redactAllFiles();
    expect(at(0).bulk).toBe('waiting');
    batch.edit(at(0).id, { type: 'removeMany', ids: boxes(at(0)).filter((b) => b.detectionId === first.id).map((b) => b.id) });
    turnUp([code]);
    await settled(() => at(0).bulk === 'done');
    expect(boxes(at(0)).some((b) => b.detectionId === code.id)).toBe(true);
    expect(batch.pending(at(0)).map((c) => c.id)).toEqual([first.id]);
  });

  it('redacts a file that was still being read once it is ready', async () => {
    open(slip(0), slip(1));
    await settled(() => at(0).reading.finished);
    batch.redactAllFiles();
    await settled(() => at(1).bulk === 'done');
    expect(boxes(at(1)).length).toBeGreaterThan(3);
    // Undo while a file is waiting: it must not be redacted afterwards.
    batch.add([slip(2)]);
    batch.redactAllFiles();
    batch.undoAllFiles();
    await allRead();
    expect(boxes(at(2))).toEqual([]);
  });

  it('says "Needs a look" while something found in a file is still showing', async () => {
    open(slip(0), slip(1));
    await allRead();
    const pan = batch.pending(at(1)).find((c) => c.category === 'pan')!;
    batch.redactAllFiles();
    batch.edit(at(1).id, { type: 'removeMany', ids: boxes(at(1)).filter((b) => b.detectionId === pan.id).map((b) => b.id) });
    expect(needsLook(batch, at(1))).toBe(true);
  });

  it('leaves out a detail the person kept in the first file', async () => {
    open(slip(0), slip(1));
    await allRead();
    const kept = batch.pending(at(0)).find((c) => c.category === 'pan')!;
    batch.reject(at(0).id, kept);
    batch.redactAllFiles();
    const pan = slips[1].secret.find((d) => d.text === 'BCDPI2345R')!;
    expect(uncovered(1)).toContainEqual(pan);
    expect(batch.pending(at(1)).some((c) => c.category === 'pan')).toBe(true);
    // They chose to keep this kind, so it isn't raised in every other file.
    expect(needsLook(batch, at(1))).toBe(false);
  });

  it('hides everything, and can go back to only what the person chose, in every file like it', async () => {
    open(slip(0), slip(1), slip(2), fixture('05-fake-pii.pdf'));
    await allRead();
    expect(batch.chosenHere()).toBeNull();
    const pan = batch.pending(at(0)).find((c) => c.category === 'pan')!;
    const others = batch.pending(at(0)).length - 1;
    batch.accept(at(0).id, [pan]);
    batch.redactAllFiles();
    expect(batch.pending(at(0))).toEqual([]);
    expect(batch.get().sweep?.chosen).toEqual({ spots: 1 });

    batch.undoAllFiles();
    batch.redactAllFiles({ onlyChosen: true });
    expect(boxes(at(0)).map((b) => b.detectionId)).toEqual([pan.id]);
    for (const n of [1, 2]) {
      expect(boxes(at(n)).length).toBe(1);
      expect(uncovered(n).map((d) => d.field)).not.toContain('pan');
      expect(needsLook(batch, at(n))).toBe(false);
      // Left visible on purpose, so the Export screen doesn't ask about them again.
      expect(batch.pending(at(n)).length).toBeGreaterThan(0);
      expect(batch.toReview(at(n))).toEqual([]);
    }
    expect(at(3).bulk).toBe('different');
    expect(boxes(at(3))).toEqual([]);

    batch.undoAllFiles();
    expect(batch.pending(at(0))).toHaveLength(others);
    expect(boxes(at(0)).map((b) => b.detectionId)).toEqual([pan.id]);
    expect(boxes(at(1))).toEqual([]);
  });

  it('a kind that was both hidden and kept is still worth a look in the other files', async () => {
    open(slip(0));
    await allRead();
    const [a, b] = batch.pending(at(0)).filter((c, _, all) => all.some((x) => x !== c && x.category === c.category));
    expect(a.category).toBe(b.category);
    batch.reject(at(0).id, a);
    expect(batch.keptKinds()).toContain(a.category);
    batch.accept(at(0).id, [b]);
    expect(batch.keptKinds()).not.toContain(a.category);
  });

  it('only offers to save a layout when another file looks like the one that was redacted', async () => {
    open(slip(0), fixture('02-multi-page.pdf'));
    await allRead();
    batch.accept(at(0).id, batch.pending(at(0)));
    batch.finishCurrent();
    expect(batch.get().layoutReady).toBe(false);
    batch.add([slip(1)]);
    await allRead();
    expect(batch.get().layoutReady).toBe(true);
  });

  it('settles the suggestions a searched-for place covers', async () => {
    open(slip(0));
    await allRead();
    const [first] = batch.pending(at(0));
    batch.acceptFound(at(0).id, [{ ...first, id: 'find-text-0-1-1', category: 'found' }]);
    expect(boxes(at(0)).map((b) => b.detectionId)).toEqual(first.rects.map(() => first.id));
    expect(batch.pending(at(0)).some((c) => c.id === first.id)).toBe(false);
  });

  it('says what to do with an old or locked Word file', async () => {
    const ole = new Uint8Array(600);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    open(new File([ole], 'essay.doc'), new File([ole], 'locked.docx'), new File([ole], 'marks.xls'));
    await settled(() => batch.get().files.every((f) => f.problem));
    expect(batch.get().files.map((f) => f.problem)).toEqual(['old-word', 'locked-word', 'not-pdf']);
  });

  it('keeps each file its own work while moving between them', async () => {
    open(slip(0), slip(1));
    await allRead();
    batch.accept(at(0).id, batch.pending(at(0)).slice(0, 2));
    const before = boxes(at(0));
    expect(batch.neighbour(-1)).toBeUndefined();
    batch.go(batch.neighbour(1)!.id);
    await settled(() => batch.get().doc?.info.fileName === slips[1].name);
    expect(boxes(batch.current)).toEqual([]);
    expect(batch.get().layoutReady).toBe(true);
    batch.go(at(0).id);
    await settled(() => batch.get().doc?.info.fileName === slips[0].name);
    expect(boxes(batch.current)).toEqual(before);
  });

  it('tries a password that worked on the other locked files', async () => {
    const locked = fixture('11-password-protected.pdf');
    open(locked, slip(0), new File([locked], 'second.pdf'));
    await settled(() => isLocked(at(0)) && isLocked(at(2)));
    batch.unlock('nope');
    await settled(() => at(0).wrongTries === 1);
    batch.unlock((await import('../../scripts/fixture-values.ts')).FIXTURE_PASSWORD);
    await settled(() => !!batch.get().doc && !at(2).problem && at(2).reading.finished);
  });

  it(`holds up to ${MAX_FILES} files and says how many did not fit`, () => {
    batch = new Batch(Array.from({ length: MAX_FILES - 1 }, () => slip(0)));
    expect(batch.add([slip(1), slip(2), slip(3)])).toBe(2);
    expect(batch.get().files).toHaveLength(MAX_FILES);
    expect(at(MAX_FILES - 1).number).toBe(MAX_FILES);
  });

  it('removes a file and keeps the numbers of the rest', async () => {
    open(fixture('15-corrupt.pdf'), slip(0), slip(1));
    await settled(() => at(0).problem === 'corrupt');
    expect(batch.remove(at(0).id)).toBe(true);
    await settled(() => batch.get().doc?.info.fileName === slips[0].name);
    expect(batch.get().files.map((f) => f.number)).toEqual([2, 3]);
  });
});

describe('a saved layout', () => {
  it('holds positions and label words, and none of what was hidden', async () => {
    open(slip(0), slip(1));
    await allRead();
    batch.redactAllFiles();
    expect(batch.save('Acme payslip')?.name).toBe('Acme payslip');
    const kept = [...store.values()].join('\n');
    for (const d of slips.flatMap((s) => s.secret)) expect(kept, d.field).not.toContain(d.text);
    for (const s of slips) expect(kept).not.toContain(s.name);
    // Not even the single words of a name or address.
    const words = slips.slice(0, 2).flatMap((s) => s.secret.flatMap((d) => d.text.split(/[\s,]+/))).filter((w) => w.length > 3);
    const stored = new Set((kept.toLowerCase().match(/[a-z0-9-]+/g) ?? []));
    expect(words.filter((w) => stored.has(w.toLowerCase()))).toEqual([]);
  });

  it('fits a similar file next time, and suggests without redacting', async () => {
    open(slip(0), slip(1));
    await allRead();
    batch.redactAllFiles();
    batch.save('Acme payslip');
    batch.stop();

    open(slip(2), slip(3));
    await allRead();
    await settled(() => batch.get().fits?.name === 'Acme payslip');
    expect(batch.pick(batch.get().fits)).toBe(2);
    expect(batch.get().files.flatMap(boxes)).toEqual([]);
    expect(at(1).same?.name).toBe('Acme payslip');
    batch.redactAllFiles();
    expect(uncovered(0, slips[2]).map((d) => d.field)).toEqual(['net']);
    expect(uncovered(1, slips[3]).map((d) => d.field)).toEqual(['net']);

    batch.rename(batch.get().savedLayouts[0].id, 'Salary slip');
    expect(batch.get().savedLayouts[0].name).toBe('Salary slip');
    batch.forget(batch.get().savedLayouts[0].id);
    expect(batch.get().savedLayouts).toEqual([]);
    expect(batch.get().picked).toBeNull();
  });
});

describe('putting suggestions together', () => {
  const c = (id: string, x: number, width: number, category = 'name'): DetectionCandidate =>
    ({ id, page: 0, category, matchedText: id, rects: [{ x, y: 0.1, width, height: 0.02 }], validation: 'format-only' }) as DetectionCandidate;
  const same = (spot: DetectionCandidate, sure = true): SameSpots => ({ candidates: [spot], sure: { [spot.id]: sure }, kinds: [] });
  const none = () => false;

  it('uses the bigger box when a check found only half a name', () => {
    const out = combine([c('half', 0.1, 0.1)], same(c('spot', 0.1, 0.3)), none);
    expect(out.list.map((x) => x.id)).toEqual(['spot']);
  });
  it('keeps the check that found all of it, and remembers that the spot matched', () => {
    const out = combine([c('all', 0.1, 0.3)], same(c('spot', 0.1, 0.3)), none);
    expect(out.list.map((x) => x.id)).toEqual(['all']);
    expect(out.same.get('all')).toBe(true);
  });
  it('never drops something already decided', () => {
    const out = combine([c('half', 0.1, 0.1)], same(c('spot', 0.1, 0.3)), (id) => id === 'half');
    expect(out.list.map((x) => x.id).sort()).toEqual(['half', 'spot']);
  });
});

describe('downloading everything', () => {
  it('sends a few small files one by one, and many or large ones as a zip', () => {
    expect(wayFor(MOST_SEPARATE, MOST_SEPARATE_BYTES)).toBe('separate');
    expect(wayFor(MOST_SEPARATE + 1, 1)).toBe('zip');
    expect(wayFor(2, MOST_SEPARATE_BYTES + 1)).toBe('zip');
    expect(sizeLabel(300_000)).toBe('less than 1 MB');
    expect(sizeLabel(9 * 1024 * 1024)).toBe('about 9 MB');
  });

  it('sorts the files: ready, not looked at, nothing hidden, stuck', async () => {
    open(slip(0), slip(1), fixture('02-multi-page.pdf'), fixture('15-corrupt.pdf'));
    await allRead();
    batch.redactAllFiles();
    const { files } = batch.get();
    const ready = usualPick(files);
    expect(ready).toEqual([at(0), at(1)]);
    expect(ready.filter(isUnseen)).toEqual([at(1)]);
    expect(files.filter((f) => !isStuck(f) && isBare(f))).toEqual([at(2)]);
    expect(files.filter(isStuck)).toEqual([at(3)]);
    const size = (quality: ExportQuality, setup = AS_IT_IS) => estimateBytes(batch, ready, { quality, setup });
    expect(size('print')).toBeGreaterThan(size('high'));
    expect(size('standard')).toBeGreaterThan(size('smallest'));
    // Half the paper, about half the size.
    expect(size('standard', { ...AS_IT_IS, paper: 'a5' })).toBeLessThan(size('standard', { ...AS_IT_IS, paper: 'a4' }) * 0.6);
    // One already downloaded isn't ticked again, unless they all were.
    batch.markSaved(at(0).id);
    expect(usualPick(batch.get().files)).toEqual([at(1)]);
    batch.markSaved(at(1).id);
    expect(usualPick(batch.get().files)).toEqual([at(0), at(1)]);
    batch.edit(at(2).id, { type: 'setRemoved', page: 0, removed: true });
    expect(keptPages(at(2))).toHaveLength(4);
  });

  it('never replaces a file already in the folder', async () => {
    const disk = new Map<string, string>([['redacted-01.pdf', 'old'], ['redacted-01 (2).pdf', 'older']]);
    const folder = {
      getFileHandle: async (name: string, o?: { create?: boolean }) => {
        if (!disk.has(name) && !o?.create) throw Object.assign(new Error(), { name: 'NotFoundError' });
        return { createWritable: async () => ({ write: async (b: Uint8Array) => void disk.set(name, new TextDecoder().decode(b)), close: async () => {} }) };
      },
    } as unknown as FileSystemDirectoryHandle;
    await writeToFolder(folder, 'redacted-01.pdf', new TextEncoder().encode('new'));
    expect([...disk]).toEqual([['redacted-01.pdf', 'old'], ['redacted-01 (2).pdf', 'older'], ['redacted-01 (3).pdf', 'new']]);
  });

  it('names files by their place, or after the originals when asked, never twice the same', () => {
    const files = [{ number: 1, name: 'a/Pay.pdf' }, { number: 3, name: 'Pay.docx' }];
    expect(outputNames(files)).toEqual(['redacted-01.pdf', 'redacted-03.pdf']);
    const kept = outputNames(files, true);
    expect(new Set(kept).size).toBe(2);
    for (const n of kept) expect(n).toMatch(/^[^/\\]+-redacted(-2)?\.pdf$/);
  });
});

describe('the Export screen', () => {
  const plan = (change: Partial<ExportPlan> = {}): ExportPlan => ({ ...FRESH_PLAN, ...change });
  const see = (change?: Partial<ExportPlan>) => workOut(batch, batch.get().files, plan(change));
  const keys = (change?: Partial<ExportPlan>) => see(change).pages.map((p) => `${batch.file(p.id)!.number}:${p.page}`);

  it('starts documents apart, and joins any mix in order when asked', async () => {
    open(slip(0), fixture('02-multi-page.pdf'));
    await allRead();
    expect(see()).toMatchObject({ as: 'separate', asPages: false });
    expect(see({ as: 'one' })).toMatchObject({ asPages: true, formats: ['pdf'], name: 'redacted-files.pdf', setup: { paper: 'same' } });
    expect(keys({ as: 'one' })).toEqual(['1:0', '2:0', '2:1', '2:2', '2:3', '2:4']);
  });

  it('keeps a new order when files are added, and what was left out', async () => {
    open(slip(0), slip(1));
    await allRead();
    const [a, b] = see({ as: 'one' }).pages;
    const order = moved([a, b], keyOf(b), keyOf(a));
    expect(keys({ as: 'one', order })).toEqual(['2:0', '1:0']);
    batch.add([slip(2)]);
    await allRead();
    expect(keys({ as: 'one', order })).toEqual(['2:0', '1:0', '3:0']);
    const left = see({ as: 'one', order, left: new Set([keyOf(a)]) });
    expect(left.leftOut).toEqual([a]);
    expect(left.included.map((f) => f.number)).toEqual([2, 3]);
  });

  it('waits for a password when asked to lock, and only where there is a PDF', async () => {
    open(slip(0));
    await allRead();
    expect(see({ password: 'left over' }).password).toBeUndefined();
    expect(see({ lock: true, password: ' ' }).problem).toBe('password');
    expect(see({ lock: true, password: 'a b' })).toMatchObject({ problem: undefined, password: 'a b' });
  });

  it('leaves out pages deleted in the editor and files that will not open', async () => {
    open(fixture('02-multi-page.pdf'), fixture('15-corrupt.pdf'));
    await allRead();
    batch.edit(at(0).id, { type: 'setRemoved', page: 1, removed: true });
    expect(keys({ as: 'one' })).toEqual(['1:0', '1:2', '1:3', '1:4']);
    expect(see({ as: 'one' }).stuck).toEqual([at(1)]);
  });

  it('exports only the pages asked for from one document, and says when the range makes no sense', async () => {
    open(fixture('02-multi-page.pdf'));
    await allRead();
    expect(keys({ which: 'some', range: '1-2, 5' })).toEqual(['1:0', '1:1', '1:4']);
    batch.keepView(at(0).id, { page: 3, zoom: 1 });
    expect(keys({ which: 'current' })).toEqual(['1:3']);
    for (const range of ['', '6', '3-1', 'all']) {
      const out = see({ which: 'some', range });
      expect(out.problem, range).toBe('range');
      // Its settings stay, with the range still there to correct.
      expect(out.included, range).toEqual([at(0)]);
      expect(out.pages, range).toHaveLength(5);
    }
    // A page deleted in the editor stays out, even if it's in the range.
    batch.edit(at(0).id, { type: 'setRemoved', page: 1, removed: true });
    expect(keys({ which: 'some', range: '1-3' })).toEqual(['1:0', '1:2']);
  });

  it('takes a custom size in either unit, and says when it is out of range', async () => {
    open(slip(0));
    await allRead();
    const custom = (w: string, h: string, unit: 'mm' | 'in' = 'mm') => see({ setup: { paper: 'custom' }, custom: [w, h], unit });
    expect(custom('8,5', '11', 'in').sheets[0]).toMatchObject({ width: 612, height: 792 });
    // Used as typed, never turned.
    expect(custom('200', '100').sheets[0].width).toBeCloseTo(toPoints(200, 'mm'));
    for (const [w, h] of [['', '100'], ['5', '100'], ['100', '9999'], ['-3', '100'], ['a', 'b']]) expect(custom(w, h).problem, w).toBe('size');
    expect(see({ setup: { paper: 'a4' }, custom: ['', ''] }).problem).toBeUndefined();
    expect(inUnit(plan({ custom: ['5', '7'], unit: 'in' }), 'mm')).toEqual({ unit: 'mm', custom: ['127', '178'] });
    expect(customSize(['1e3', '100'], 'mm')).toBeNull();
  });
});
