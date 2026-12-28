/**
 * The deeper scan and the Review list's "Redact All": the scan starts by
 * itself once everything is read, looks again until nothing new turns up, only
 * ever suggests, and nothing waits for it.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/batch/preview', () => ({ drawPreview: async () => ({ url: 'blob:preview', aspect: 0.7, rotation: 0, bytes: 8000 }) }));
vi.mock('../../src/detect/barcodes', () => ({ findBarcodesOnPage: async () => [] }));
vi.mock('../../src/ocr/ocr', () => ({ prepareReader: vi.fn(async () => 'main'), takeHindiMissing: () => false, readerComesEarly: vi.fn(() => true) }));
vi.mock('../../src/detect/ocrScan', () => ({ ocrDetect: vi.fn() }));

import { Batch } from '../../src/batch/Batch';
import { DEEP_SIZES } from '../../src/batch/read';
import type { BatchFile } from '../../src/batch/types';
import { ocrDetect } from '../../src/detect/ocrScan';
import { prepareReader, readerComesEarly } from '../../src/ocr/ocr';
import type { DetectionCandidate } from '../../src/types/detection';
import { FRESH_PLAN, workOut } from '../../src/ui/files/exportPlan';
import { statusOf } from '../../src/ui/files/fileStatus';

const fixture = (name: string) => new File([readFileSync(`tests/fixtures/${name}`)], name);
const settled = (check: () => boolean) => vi.waitFor(() => expect(check()).toBe(true), { timeout: 15_000, interval: 10 });

let batch: Batch;
/** Every page looked at: its number, and at what size. */
let looks: { page: number; size: number }[];
/** What a look at a page turns up. */
let finds: (page: number, look: number) => number[];
/** Set to hold the reader up. */
let hold: Promise<void> | null;

const spot = (id: string, page: number, y: number): DetectionCandidate =>
  ({ id, page, category: 'pan', matchedText: 'ABCPT1234Q', rects: [{ x: 0.7, y, width: 0.1, height: 0.02 }], validation: 'format-only', fromImage: true }) as DetectionCandidate;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  looks = [];
  finds = () => [];
  hold = null;
  vi.mocked(readerComesEarly).mockReturnValue(true);
  vi.mocked(prepareReader).mockResolvedValue('main');
  vi.mocked(ocrDetect).mockImplementation(async (_doc, targets, opts = {}) => {
    const { page } = targets[0];
    await hold;
    await new Promise((r) => setTimeout(r, 2));
    if (opts.signal?.aborted) throw new DOMException('cancelled', 'AbortError');
    looks.push({ page: page.index, size: opts.size! });
    opts.onPage?.(finds(page.index, DEEP_SIZES.indexOf(opts.size!)).map((y, i) => spot(`${opts.idPrefix}-${page.index}-${i}`, page.index, y)), page.index, [], false);
    return [];
  });
});
afterEach(() => {
  batch?.stop();
  vi.unstubAllGlobals();
});

const open = (...names: string[]) => {
  batch = new Batch(names.map(fixture));
  batch.start();
};
const at = (n: number): BatchFile => batch.get().files[n];
const boxes = (n: number) => at(n).redactions.present.boxes;
const done = (n: number) => settled(() => at(n).reading.deep.status === 'done');

describe('the deeper scan', () => {
  it('starts by itself, and looks again only at pages where it found something, until there is nothing new', async () => {
    // Page 2 gives something up on the first two looks.
    finds = (page, look) => (page === 1 && look < 2 ? [0.9 + look * 0.04] : []);
    open('02-multi-page.pdf');
    await done(0);
    const pages = at(0).info!.pageCount;
    expect(looks.slice(0, pages).map((l) => l.page)).toEqual(Array.from({ length: pages }, (_, i) => i));
    expect(looks.slice(pages)).toEqual([
      { page: 1, size: DEEP_SIZES[1] },
      { page: 1, size: DEEP_SIZES[2] },
    ]);
    expect(at(0).reading.deep.found).toBe(2);
    // Suggestions, each with an id of its own. Nothing is blacked out for the person.
    expect(new Set(batch.pending(at(0)).map((c) => c.id)).size).toBe(batch.pending(at(0)).length);
    expect(boxes(0)).toEqual([]);
  });

  it('stops after the last size, even if every look finds something', async () => {
    finds = (_page, look) => [0.9 + look * 0.025];
    open('01-one-page-text.pdf');
    await done(0);
    expect(looks.map((l) => l.size)).toEqual(DEEP_SIZES);
  });

  it('never holds up an export', async () => {
    let go = () => {};
    hold = new Promise((r) => (go = r));
    open('05-fake-pii.pdf');
    await settled(() => at(0).reading.deep.status === 'running');
    expect(at(0).reading.finished).toBe(true);
    batch.redactAll();
    const out = workOut(batch, batch.get().files, FRESH_PLAN);
    expect(out.waiting).toEqual([]);
    expect(out.problem).toBeFalsy();
    go();
    await done(0);
  });

  it('does the open file first, then the rest, and carries on where it was after a change of file', async () => {
    open('02-multi-page.pdf', '05-fake-pii.pdf');
    await settled(() => looks.length >= 2);
    const pages = at(0).info!.pageCount;
    batch.go(at(1).id);
    await done(1);
    await done(0);
    // Each page once, however it was interrupted.
    expect(looks.length).toBe(pages + at(1).info!.pageCount);
    expect(at(0).reading.deep.left).toEqual([]);
  });

  it('gives up quietly when the reader is not there, and tries again after "Try again"', async () => {
    vi.mocked(prepareReader).mockRejectedValue(new Error('offline'));
    open('05-fake-pii.pdf');
    await settled(() => at(0).reading.deep.status === 'failed');
    expect(at(0).reading.finished).toBe(true);
    vi.mocked(prepareReader).mockResolvedValue('main');
    batch.readImagesNow();
    await done(0);
  });

  it("doesn't download the reader on a phone just for this, unless asked", async () => {
    vi.mocked(readerComesEarly).mockReturnValue(false);
    open('05-fake-pii.pdf');
    await settled(() => at(0).reading.finished);
    await new Promise((r) => setTimeout(r, 30));
    expect(at(0).reading.deep.status).toBe('waiting');
    expect(batch.scansDeeper(at(0))).toBe(false);
    batch.scanDeeperNow();
    await done(0);
  });

  it('says so when something turns up after the file was redacted, but not under a box that is there already', async () => {
    let go = () => {};
    hold = new Promise((r) => (go = r));
    finds = (_page, look) => (look === 0 ? [0.9, 0.95] : []);
    open('05-fake-pii.pdf');
    await settled(() => at(0).reading.deep.status === 'running');
    batch.redactAll();
    const before = boxes(0).length;
    batch.edit(at(0).id, { type: 'add', rect: { id: 'mine', page: 0, rect: { x: 0.68, y: 0.94, width: 0.2, height: 0.04 }, source: 'manual' } });
    batch.markSaved(at(0).id);
    go();
    await done(0);
    expect(boxes(0).length).toBe(before + 1);
    expect(batch.pending(at(0)).map((c) => c.rects[0].y)).toEqual([0.9]);
    expect(statusOf(batch, at(0)).text).toBe('1 more found');
    // The box over the other one goes: it is suggested after all.
    batch.edit(at(0).id, { type: 'delete', id: 'mine' });
    expect(batch.pending(at(0))).toHaveLength(2);
  });
});

describe('"Redact All" in the Review list', () => {
  it('covers the open file only, and is taken back without touching other boxes', async () => {
    open('05-fake-pii.pdf', '06-split-identifiers.pdf');
    await settled(() => batch.get().files.every((f) => f.reading.finished));
    const found = batch.pending(at(0)).length;
    batch.edit(at(0).id, { type: 'add', rect: { id: 'mine', page: 0, rect: { x: 0, y: 0, width: 0.1, height: 0.1 }, source: 'manual' } });
    batch.redactAll();
    expect(batch.pending(at(0))).toEqual([]);
    expect(boxes(1)).toEqual([]);
    expect(batch.pending(at(1)).length).toBeGreaterThan(0);

    // One detail on its own, and back.
    const [first] = batch.suggestions(at(0)).list;
    batch.unaccept(at(0).id, first);
    expect(batch.pending(at(0)).map((c) => c.id)).toEqual([first.id]);
    batch.redactAll();
    expect(batch.pending(at(0))).toEqual([]);

    batch.undoAll();
    expect(boxes(0).map((b) => b.id)).toEqual(['mine']);
    expect(batch.pending(at(0))).toHaveLength(found);
    expect(batch.allBoxes(at(0))).toEqual([]);
  });

  it('takes back only this file after "Redact all files"', async () => {
    open('05-fake-pii.pdf', '06-split-identifiers.pdf');
    await settled(() => batch.get().files.every((f) => f.reading.finished));
    batch.redactAllFiles();
    const other = boxes(1).length;
    expect(other).toBeGreaterThan(0);
    batch.undoAll();
    expect(boxes(0)).toEqual([]);
    expect(boxes(1)).toHaveLength(other);
  });
});
