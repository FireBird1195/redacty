/**
 * What the person chose on the Export screen, and what comes out of it. The
 * choices are kept while the files are open, so going back to check a page
 * doesn't lose them. Nothing here is ever stored.
 */
import type { Batch } from '../../batch/Batch';
import { isBare, isStuck, isUnseen, isWaiting, usualPick } from '../../batch/downloads';
import { pagesToExport, shapeOf, type PageRef } from '../../batch/makeFile';
import type { BatchFile } from '../../batch/types';
import { formatOf, outputNames, tidyFileName } from '../../export/outputName';
import { CUSTOM_LIMITS, fromPoints, layOut, pagesIn, PAPERS, settle, toPoints, type PageSetup, type Sheet, type Unit } from '../../export/pageSetup';
import type { ExportQuality, OutputFormat, PhotoSize } from '../../types/export';
import { keyOf } from './usePagePictures';

export interface ExportPlan {
  /** Several files: one PDF, or a file each. Unset until the person says. */
  as?: 'one' | 'separate';
  photosAsPdf: boolean;
  /** Pages in the person's order, by key. Pages not in it come after. */
  order: string[];
  /** Pages left out of the PDF, by key. */
  left: ReadonlySet<string>;
  /** Files ticked or unticked by hand, when each comes back on its own. */
  ticked: Readonly<Record<string, boolean>>;
  /** Only what the person changed; the rest follows what's being exported. */
  setup: Partial<PageSetup>;
  /** The custom paper as typed, width and height. */
  custom?: [string, string];
  unit: Unit;
  /** One document: which of its pages. */
  which: 'all' | 'current' | 'some';
  /** As typed: "1-3, 5". */
  range: string;
  quality: ExportQuality;
  photoSize: PhotoSize;
  grey: boolean;
  /** Lock the finished PDFs. */
  lock: boolean;
  /** As typed. Only ever in memory. */
  password: string;
  name?: string;
  keepNames: boolean;
  toFolder: boolean;
}

export const FRESH_PLAN: ExportPlan = { photosAsPdf: false, order: [], left: new Set(), ticked: {}, setup: {}, unit: 'mm', which: 'all', range: '', quality: 'standard', photoSize: 'full', grey: false, lock: false, password: '', keepNames: false, toFolder: false };

export interface Outcome {
  as: 'one' | 'separate';
  /** The left side shows the pages of one PDF, rather than a tile for each file. */
  asPages: boolean;
  /** Files that open. */
  usable: BatchFile[];
  stuck: BatchFile[];
  /** Files with something in what comes out. */
  included: BatchFile[];
  /** One PDF: its pages, and the ones left out. */
  pages: PageRef[];
  leftOut: PageRef[];
  sheets: Sheet[];
  setup: PageSetup;
  /** Something typed that can't be used yet. */
  problem?: 'size' | 'range' | 'password';
  /** Lock the PDFs with this. */
  password?: string;
  /** What each finished file is. One PDF: a single entry. */
  formats: OutputFormat[];
  names: string[];
  /** The suggested name, when there is one file. */
  name: string;
  /** For the notice. */
  bare: BatchFile[];
  undecided: BatchFile[];
  unseen: BatchFile[];
  waiting: BatchFile[];
  /** Files with writing the image reader couldn't make out, and the first such page. */
  unread: { file: BatchFile; page: number }[];
}

/** A custom paper as typed, or null if it isn't a size that can be used. "8,5" is 8.5 in much of the world. */
export function customSize([w, h]: [string, string], unit: Unit): PageSetup['custom'] | null {
  const [least, most] = CUSTOM_LIMITS[unit];
  const [width, height] = [w, h].map((t) => (/^\s*\d+([.,]\d+)?\s*$/.test(t) ? Number(t.replace(',', '.')) : NaN));
  if (![width, height].every((n) => n >= least && n <= most)) return null;
  return { width: toPoints(width, unit), height: toPoints(height, unit), unit };
}

/** What the custom fields hold: what was typed, or A4 to start from. */
export const customText = (plan: ExportPlan): [string, string] => plan.custom ?? (PAPERS.a4[plan.unit].map(String) as [string, string]);

/** Changes the unit everywhere, and what was typed with it. */
export function inUnit(plan: ExportPlan, unit: Unit): Partial<ExportPlan> {
  const size = plan.custom && customSize(plan.custom, plan.unit);
  return { unit, ...(size ? { custom: [String(fromPoints(size.width, unit)), String(fromPoints(size.height, unit))] } : {}) };
}

export function workOut(batch: Batch, files: BatchFile[], plan: ExportPlan): Outcome {
  const stuck = files.filter(isStuck);
  const usable = files.filter((f) => !isStuck(f));
  const photosOnly = usable.length > 0 && usable.every((f) => f.photo);
  // Several photos are nearly always wanted together; anything else, apart.
  const as = files.length > 1 ? (plan.as ?? (photosOnly && usable.length > 1 ? 'one' : 'separate')) : 'separate';
  const single = files.length === 1 ? files[0] : null;
  const asPages = as === 'one' || (!!single && formatOf(single, plan.photosAsPdf) === 'pdf');

  let included: BatchFile[];
  let pages: PageRef[] = [];
  let leftOut: PageRef[] = [];
  let problem: Outcome['problem'];
  if (asPages) {
    let all = usable.flatMap(pagesToExport);
    if (single?.info && plan.which !== 'all') {
      const some = plan.which === 'current' ? [batch.viewOf(single.id).page] : pagesIn(plan.range, single.info.pageCount);
      // Not readable yet, mid-typing: every page stays in view until it is.
      if (some) all = all.filter((p) => some.includes(p.page));
      else problem = 'range';
    }
    const byKey = new Map(all.map((p) => [keyOf(p), p]));
    const known = plan.order.flatMap((k) => byKey.get(k) ?? []);
    const inOrder = new Set(known);
    const sorted = [...known, ...all.filter((p) => !inOrder.has(p))];
    pages = sorted.filter((p) => !plan.left.has(keyOf(p)));
    leftOut = sorted.filter((p) => plan.left.has(keyOf(p)));
    const ids = new Set(pages.map((p) => p.id));
    // Not read yet: its pages aren't known, but it will be in there.
    included = usable.filter((f) => ids.has(f.id) || !f.info || f === single);
  } else {
    const usual = new Set(usualPick(files));
    included = usable.filter((f) => plan.ticked[f.id] ?? usual.has(f));
  }

  const shapes = pages.map((p) => shapeOf(batch.file(p.id)!, p.page));
  const custom = customSize(customText(plan), plan.unit);
  const setup = settle(shapes, { ...plan.setup, ...(custom ? { custom } : {}) }, as === 'one');
  if (setup.paper === 'custom' && !custom) problem ??= 'size';
  const formats: OutputFormat[] = as === 'one' ? ['pdf'] : included.map((f) => formatOf(f, plan.photosAsPdf));
  const lock = plan.lock && formats.includes('pdf');
  if (lock && !plan.password.trim()) problem ??= 'password';
  const names = outputNames(included, plan.keepNames, plan.photosAsPdf);
  const name = as === 'one' ? (photosOnly ? 'redacted-photos.pdf' : 'redacted-files.pdf') : single ? (single.photo ? tidyFileName('redacted-photo', formats[0]) : tidyFileName('')) : (names[0] ?? '');
  return {
    as,
    asPages,
    usable,
    stuck,
    included,
    pages,
    leftOut,
    sheets: asPages ? layOut(shapes, setup) : [],
    setup,
    problem,
    password: lock ? plan.password : undefined,
    formats,
    names,
    name,
    bare: included.filter((f) => f.info && isBare(f)),
    undecided: included.filter((f) => batch.toReview(f).length > 0),
    unseen: included.filter(isUnseen),
    waiting: included.filter(isWaiting),
    unread: included.flatMap((f) => {
      const page = f.reading.unread.find((p) => !f.redactions.present.pages[p]?.removed);
      return page === undefined ? [] : [{ file: f, page }];
    }),
  };
}

/** Moves one page to sit before another (or last, with null). */
export function moved(pages: PageRef[], from: string, before: string | null): string[] {
  const keys = pages.map(keyOf).filter((k) => k !== from);
  keys.splice(before === null ? keys.length : keys.indexOf(before), 0, from);
  return keys;
}
